-- Старые счётчики ответов не имеют даты. Храним их отдельно от новых ответов.
create table if not exists bot_private.answers (
  user_id uuid references public.profiles(id) on delete cascade,
  source_id uuid not null,
  imported_ok integer not null,
  imported_wrong integer not null,
  ok integer not null,
  wrong integer not null,
  primary key (user_id,source_id)
);
alter table bot_private.activity add column if not exists ok integer;
alter table bot_private.activity add column if not exists wrong integer;

-- Для старых записей дата первого знакомства неизвестна. updated_at для этого не подходит.
alter table public.word_errors add column if not exists first_seen_at timestamptz;
create or replace function bot_private.mark_first_seen() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.seen>0 and coalesce(old.seen,0)=0 then new.first_seen_at := now(); end if;
  return new;
end $$;
drop trigger if exists bot_first_seen on public.word_errors;
create trigger bot_first_seen before insert or update of seen on public.word_errors
for each row execute function bot_private.mark_first_seen();

create or replace function bot_private.record_answers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ok+new.wrong > coalesce(old.ok,0)+coalesce(old.wrong,0) then
    insert into bot_private.activity(user_id,ok,wrong)
    values(new.user_id,new.ok-coalesce(old.ok,0),new.wrong-coalesce(old.wrong,0));
  end if;
  return new;
end $$;
drop trigger if exists bot_record_answers on bot_private.answers;
create trigger bot_record_answers after insert or update on bot_private.answers
for each row execute function bot_private.record_answers();

-- Старые клиенты по-прежнему могут вызвать fn_fetch_progress.
create or replace function public.fn_sync_progress(p_source uuid, p_imported_ok int,
  p_imported_wrong int, p_ok int, p_wrong int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  if least(p_imported_ok,p_imported_wrong,p_ok,p_wrong)<0
     or greatest(p_imported_ok,p_imported_wrong,p_ok,p_wrong)>10000000 then
    raise exception 'invalid counters';
  end if;
  if p_imported_ok+p_imported_wrong+p_ok+p_wrong>0 then
    insert into bot_private.answers as a(user_id,source_id,imported_ok,imported_wrong,ok,wrong)
    values(uid,p_source,p_imported_ok,p_imported_wrong,p_ok,p_wrong)
    on conflict(user_id,source_id) do update
      set ok=greatest(a.ok,excluded.ok),wrong=greatest(a.wrong,excluded.wrong)
      where a.ok<excluded.ok or a.wrong<excluded.wrong;
  end if;
  return public.fn_fetch_progress() || (
    select jsonb_build_object('totalExercises',coalesce(sum(imported_ok+imported_wrong+ok+wrong),0),
                              'totalMistakes',coalesce(sum(imported_wrong+wrong),0))
    from bot_private.answers where user_id=uid
  );
end $$;
revoke all on function public.fn_sync_progress(uuid,int,int,int,int) from public,anon;
grant execute on function public.fn_sync_progress(uuid,int,int,int,int) to authenticated;

create or replace function public.fn_reset_progress() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  delete from bot_private.answers where user_id=uid;
  delete from bot_private.activity where user_id=uid;
  delete from public.user_progress where user_id=uid;
  delete from public.daily_xp where user_id=uid;
  delete from public.word_errors where user_id=uid;
  update public.profiles set xp=0, hearts=20, hearts_updated_at=now(),
    streak=0, last_active_date=null where id=uid;
end $$;
revoke all on function public.fn_reset_progress() from public,anon;
grant execute on function public.fn_reset_progress() to authenticated;

-- Профиль, созданный в пределах недели, целиком попадает в период по дате
-- сохранения в облаке. Иначе для прохождений учитываем только датированные события.
create or replace function public.bot_report(p_chat bigint, p_zone text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with days as (select (now() at time zone p_zone)::date as today),
  player as (
    select p.*, (today-6)::timestamp at time zone p_zone as since
    from public.profiles p cross join days where p.tg_id=p_chat
  ), history as (
    select a.* from bot_private.activity a join player p on p.id=a.user_id
    where a.at_time>=now()-interval '8 days'
  ), week as (
    select count(lesson) as lessons, coalesce(sum(xp),0) as xp,
      round(100.0*sum(ok)/nullif(sum(ok+wrong),0)) as accuracy,
      coalesce(bool_or(xp>0 and (at_time at time zone p_zone)::date=today),false) as goal
    from history,days where (at_time at time zone p_zone)::date between today-6 and today
  ), saved as (
    select coalesce(jsonb_agg(lesson_id),'[]') as done, coalesce(sum(completed_count),0) as runs,
      count(*) filter(where best_score>=95) as perfect
    from public.user_progress u join player p on u.user_id=p.id where completed_count>0
  ), words as (
    select count(*) filter(where seen>0) as known, count(*) filter(where errors>0) as weak,
      count(*) filter(where seen>0 and first_seen_at>=since) as fresh
    from public.word_errors w join player p on w.user_id=p.id
  ), totals as (
    select round(100.0*sum(imported_ok+ok)/nullif(sum(imported_ok+imported_wrong+ok+wrong),0)) as accuracy
    from bot_private.answers a join player p on p.id=a.user_id
  ), legacy as (
    -- Остаток за дни до запуска журнала известен лишь по дате daily_xp (UTC).
    select coalesce(sum(greatest(0,d.xp-coalesce((
      select sum(h.xp) from history h where (h.at_time at time zone 'UTC')::date=d.day
    ),0))),0) as xp
    from public.daily_xp d join player p on p.id=d.user_id cross join days
    where d.day between today-6 and today
  )
  select jsonb_build_object(
    'done',saved.done,'perfect',saved.perfect,'known',words.known,'weak',words.weak,
    'overallAccuracy',totals.accuracy,'streak',coalesce(p.streak,0),'total',coalesce(p.xp,0),
    'goal',week.goal,'lessons',case when p.created_at>=p.since then saved.runs else week.lessons end,
    'words',case when p.created_at>=p.since then words.known else words.fresh end,
    'accuracy',week.accuracy,
    'xp',case when p.created_at>=p.since then p.xp else week.xp+legacy.xp end
  ) from saved,words,totals,week,legacy left join player p on true
$$;
revoke all on function public.bot_report(bigint,text) from public, anon, authenticated;
grant execute on function public.bot_report(bigint,text) to service_role;

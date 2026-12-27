-- Keep legacy clients working. Missing manifests use the immutable 6db8fa7 baseline in the app.
alter table public.user_progress add column if not exists material jsonb;
alter table public.profiles add column if not exists daily_goal int check (daily_goal in (10,20,40));

create or replace function bot_private.save_material(lesson text, manifest jsonb)
returns void language plpgsql set search_path='' as $$
declare
  previous jsonb;
  ids jsonb;
begin
  if manifest is null or manifest = 'null'::jsonb then return; end if;
  if jsonb_typeof(manifest->'words') is distinct from 'array'
    or coalesce(manifest->>'version','') !~ '^([0-9a-f]{1,8}|legacy)$'
    or jsonb_array_length(manifest->'words') > 1000
    or exists(select from jsonb_array_elements_text(manifest->'words') w(id)
              where id is null or id !~ '^[a-z0-9_]{1,128}$')
    then raise exception 'invalid lesson material'; end if;
  select material into previous from public.user_progress
    where user_id=auth.uid() and lesson_id=lesson for update;
  if not found then return; end if;
  select coalesce(jsonb_agg(distinct id order by id),'[]') into ids
    from jsonb_array_elements_text(coalesce(previous->'words','[]') || (manifest->'words')) w(id);
  if jsonb_array_length(ids)>1000 then raise exception 'too many words'; end if;
  -- An older device can contribute words but must never remove newer ones.
  update public.user_progress set material=jsonb_build_object('words',ids,
    'version',case when manifest->'words' @> ids then manifest->>'version' else previous->>'version' end)
    where user_id=auth.uid() and lesson_id=lesson;
end $$;
revoke all on function bot_private.save_material(text,jsonb) from public,anon,authenticated;

create or replace function public.fn_award_material(p_attempt_id uuid, p_lesson_id text,
    p_score int, p_revision uuid, p_material jsonb)
returns int language plpgsql security definer set search_path='' as $$
declare reward int;
begin
  reward := public.fn_award_attempt(p_attempt_id,p_lesson_id,p_score,p_revision);
  perform bot_private.save_material(p_lesson_id,p_material);
  return reward;
end $$;
revoke all on function public.fn_award_material(uuid,text,int,uuid,jsonb) from public,anon;
grant execute on function public.fn_award_material(uuid,text,int,uuid,jsonb) to authenticated;

create table if not exists bot_private.review_receipts (
  user_id uuid references public.profiles(id) on delete cascade,
  attempt_id uuid, correct int not null, total int not null, xp int not null,
  primary key(user_id,attempt_id)
);
alter table bot_private.review_receipts enable row level security;
revoke all on bot_private.review_receipts from public,anon,authenticated;
create or replace function public.fn_review_attempt(p_id uuid,p_correct int,p_total int,p_revision uuid)
returns int language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  revision uuid;
  receipt bot_private.review_receipts%rowtype;
  reward int;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_id is null or p_correct is null or p_total is null or p_total not between 1 and 10
     or p_correct not between 0 and p_total then raise exception 'invalid review'; end if;
  insert into public.profiles(id) values(actor) on conflict(id) do nothing;
  select progress_revision into revision from public.profiles where id=actor for update;
  if revision is distinct from p_revision then raise exception 'progress revision changed'; end if;
  select * into receipt from bot_private.review_receipts where user_id=actor and attempt_id=p_id;
  if found then
    if receipt.correct<>p_correct or receipt.total<>p_total then raise exception 'review conflict'; end if;
    return receipt.xp;
  end if;
  select xp into strict reward from public.fn_award_review(p_correct,p_total,'{}');
  insert into bot_private.review_receipts values(actor,p_id,p_correct,p_total,reward);
  return reward;
end $$;
revoke all on function public.fn_review_attempt(uuid,int,int,uuid) from public,anon;
grant execute on function public.fn_review_attempt(uuid,int,int,uuid) to authenticated;

create or replace function public.fn_fetch_progress()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select jsonb_build_object(
    'xp',                 p.xp,
    'dailyGoal',          p.daily_goal,
    'goalProgress', (
      select jsonb_build_object('xp', coalesce(sum(a.xp),0),
        'until',(extract(epoch from ((local_day+1)::timestamp at time zone zone))*1000)::bigint)
      from (select zone,(now() at time zone zone)::date as local_day
        from public.bot_settings where chat_id=p.tg_id) b
      left join bot_private.activity a on a.user_id=p.id and a.at_time >= (local_day::timestamp at time zone zone)
      group by local_day,zone
    ),
    'hearts',             p.hearts,
    'heartsUpdatedAt',    (extract(epoch from p.hearts_updated_at) * 1000)::bigint,
    'streak',             p.streak,
    'lastActiveDay',      case when p.last_active_date is null then null
                               else to_char(p.last_active_date, 'YYYY-MM-DD') end,
    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'lessonId', up.lesson_id,
        'material', up.material,
        'score',    up.best_score,
        'accuracy', up.accuracy,
        'xp',       up.total_xp,
        'completedAt', (extract(epoch from up.updated_at) * 1000)::bigint
      ))
      from public.user_progress up where up.user_id = v_uid
    ), '[]'::jsonb),
    'dailyXp', coalesce((
      select jsonb_object_agg(to_char(dx.day, 'YYYY-MM-DD'), dx.xp)
      from public.daily_xp dx where dx.user_id = v_uid
    ), '{}'::jsonb),
    'wordStats', coalesce((
      select jsonb_object_agg(we.word_id, jsonb_build_object(
        'schedule', case when we.practice_at is not null then
          jsonb_build_object('at', we.practice_at, 'step', we.practice_step) end,
        'errors', we.errors,
        'seen',   we.seen,
        'lastErrorAt', coalesce((extract(epoch from we.last_error_at) * 1000)::bigint, 0)
      ))
      from public.word_errors we where we.user_id = v_uid
    ), '{}'::jsonb)
  ) into v_out
  from public.profiles p
  where p.id = v_uid;

  return coalesce(v_out, '{}'::jsonb);
end $$;

create or replace function public.fn_push_progress(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare revision uuid; item jsonb;
begin
  select progress_revision into revision from public.profiles where id=auth.uid() for update;
  if revision is not null and revision::text is distinct from payload->>'progressRevision' then
    raise exception 'progress revision changed';
  end if;
  perform bot_private.fn_push_progress(payload);
  perform bot_private.save_schedule(payload->'wordStats');
  if payload ? 'dailyGoal' then
    update public.profiles set daily_goal=(payload->>'dailyGoal')::int where id=auth.uid();
  end if;
  for item in select * from jsonb_array_elements(payload->'lessons') loop
    perform bot_private.save_material(item->>'lessonId',item->'material');
  end loop;
  return public.fn_fetch_progress();
end $$;

create or replace function public.fn_reset_progress() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  perform 1 from public.profiles where id=uid for update;
  delete from bot_private.review_receipts where user_id=uid;
  delete from bot_private.lesson_steps where user_id=uid;
  delete from bot_private.answers where user_id=uid;
  delete from bot_private.activity where user_id=uid;
  delete from public.user_progress where user_id=uid;
  delete from public.daily_xp where user_id=uid;
  delete from public.word_errors where user_id=uid;
  update public.profiles set daily_goal=null, xp=0, hearts=20, hearts_updated_at=now(),
    streak=0, last_active_date=null where id=uid;
end $$;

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
      coalesce(sum(xp) filter(where (at_time at time zone p_zone)::date=today),0) as today_xp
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
    'goal',week.today_xp >= coalesce(p.daily_goal,1),'lessons',case when p.created_at>=p.since then saved.runs else week.lessons end,
    'words',case when p.created_at>=p.since then words.known else words.fresh end,
    'accuracy',week.accuracy,
    'xp',case when p.created_at>=p.since then p.xp else week.xp+legacy.xp end
  ) from saved,words,totals,week,legacy left join player p on true
$$;
revoke all on function public.bot_report(bigint,text) from public, anon, authenticated;
grant execute on function public.bot_report(bigint,text) to service_role;

-- No backfill: a previously seen word starts due, with its historical counters intact.
alter table public.word_errors add column if not exists practice_at bigint;
alter table public.word_errors add column if not exists practice_step smallint
  check (practice_step between 0 and 5);

create or replace function bot_private.save_schedule(words jsonb)
returns void language sql set search_path = '' as $$
  update public.word_errors w
  set practice_at = s.at_ms, practice_step = s.step
  from (
    select key, (value #>> '{schedule,at}')::bigint as at_ms,
      (value #>> '{schedule,step}')::integer as step
    from jsonb_each(words)
  ) s
  where w.user_id = auth.uid() and w.word_id = s.key
    and s.step between 0 and 5 and s.at_ms between 1 and 8639999999999999
    and (w.practice_at is null or s.at_ms > w.practice_at
      or (s.at_ms = w.practice_at and s.step < w.practice_step));
$$;
revoke all on function bot_private.save_schedule(jsonb) from public, anon, authenticated;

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
    'hearts',             p.hearts,
    'heartsUpdatedAt',    (extract(epoch from p.hearts_updated_at) * 1000)::bigint,
    'streak',             p.streak,
    'lastActiveDay',      case when p.last_active_date is null then null
                               else to_char(p.last_active_date, 'YYYY-MM-DD') end,
    'lessons', coalesce((
      select jsonb_agg(jsonb_build_object(
        'lessonId', up.lesson_id,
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
declare revision uuid;
begin
  select progress_revision into revision from public.profiles where id=auth.uid() for update;
  if revision is not null and revision::text is distinct from payload->>'progressRevision' then
    raise exception 'progress revision changed';
  end if;
  perform bot_private.fn_push_progress(payload);
  perform bot_private.save_schedule(payload->'wordStats');
  return public.fn_fetch_progress();
end $$;

do $$
begin
  if to_regprocedure('bot_private.fn_award_review(int,int,jsonb)') is null then
    alter function public.fn_award_review(int,int,jsonb) set schema bot_private;
  end if;
end $$;
revoke all on function bot_private.fn_award_review(int,int,jsonb) from public, anon, authenticated;

create or replace function public.fn_award_review(p_correct int, p_total int, p_word_errors jsonb default '{}'::jsonb)
returns table (xp integer, streak integer, total_xp integer)
language plpgsql security definer set search_path = '' as $$
begin
  return query select * from bot_private.fn_award_review(p_correct,p_total,p_word_errors);
  perform bot_private.save_schedule(p_word_errors);
end $$;
revoke all on function public.fn_award_review(int,int,jsonb) from public, anon;
grant execute on function public.fn_award_review(int,int,jsonb) to authenticated;

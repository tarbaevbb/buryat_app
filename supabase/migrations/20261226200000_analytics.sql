-- A learner may send only their own course step outcomes. The editor gets
-- aggregate counts. No names, prompts or submitted answers enter this table.
create table if not exists bot_private.lesson_steps (
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_id uuid not null,
  step_no smallint not null check (step_no between 1 and 200),
  lesson_id text not null,
  task_id text not null,
  wrong boolean not null,
  solved boolean not null,
  last_at timestamptz not null,
  primary key(user_id,attempt_id,step_no)
);
create index if not exists lesson_steps_time on bot_private.lesson_steps(last_at);
revoke all on bot_private.lesson_steps from public,anon,authenticated;
alter table bot_private.lesson_steps enable row level security;

create or replace function public.record_lesson_steps(p_steps jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare learner uuid := auth.uid();
begin
  if not exists (select from public.profiles where id=learner and tg_id is not null) then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps)>50 then
    raise exception 'invalid step batch';
  end if;

  insert into bot_private.lesson_steps as existing
    (user_id,attempt_id,step_no,lesson_id,task_id,wrong,solved,last_at)
  select learner, s.attempt, s.position, s.lesson, s.task, s.wrong, s.solved,
         least(now(),to_timestamp(s.at/1000.0))
    from jsonb_to_recordset(p_steps) as s(attempt uuid,position integer,
      lesson text,task text,wrong boolean,solved boolean,at bigint)
    join public.lessons l on l.id=s.lesson
    where s.position between 1 and 200 and s.attempt is not null
      and s.wrong is not null and s.solved is not null
      and s.at between extract(epoch from now()-interval '31 days')*1000 and extract(epoch from now()+interval '1 day')*1000
      and char_length(s.task)<=150
      and (s.task='match' or s.task ~ '^(select|reverse|build|sentence-select):[a-z0-9_]+$'
        or (s.task ~ '^[a-z0-9_]+:scene:[0-9]+$' and split_part(s.task,':',1)=s.lesson))
  on conflict (user_id,attempt_id,step_no) do update
    set wrong=existing.wrong or excluded.wrong, solved=existing.solved or excluded.solved,
        last_at=greatest(existing.last_at,excluded.last_at)
    where existing.lesson_id=excluded.lesson_id and existing.task_id=excluded.task_id;
  -- The report offers at most 30 calendar days. Limit per-learner storage.
  delete from bot_private.lesson_steps where user_id=learner and last_at<now()-interval '31 days';
end $$;
revoke all on function public.record_lesson_steps(jsonb) from public,anon;
grant execute on function public.record_lesson_steps(jsonb) to authenticated;

create or replace function public.editor_analytics(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  claims jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
  today date := (now() at time zone 'Asia/Irkutsk')::date;
  since timestamptz;
begin
  if not exists (
    select from public.editor_roles r join auth.users u on u.id=r.user_id
    where r.user_id=auth.uid() and r.email=lower(u.email)
      and r.email=lower(claims->>'email') and claims->'amr' @> '[{"method":"otp"}]'::jsonb
  ) then raise insufficient_privilege using message='editor_access_denied'; end if;
  if p_days is null or p_days not in (7,30) then raise exception 'invalid reporting period'; end if;
  since := (today-p_days+1)::timestamp at time zone 'Asia/Irkutsk';

  return (
    with activity as (
      -- Existing server activity includes reviews and older app versions.
      select a.user_id,(a.at_time at time zone 'Asia/Irkutsk')::date as day,
        a.lesson,a.ok,a.wrong
      from bot_private.activity a join public.profiles p on p.id=a.user_id
      where p.tg_id is not null and (a.ok is not null or a.lesson is not null or a.xp>0)
    ), steps as (
      select * from bot_private.lesson_steps where last_at>=since
    ), active as (
      -- Include learners who opened a lesson but did not submit an answer yet.
      select user_id from activity where day between today-p_days+1 and today
      union select user_id from steps
    ), totals as (
      select (select count(*) from active) as learners, count(lesson) as completed,
        round(100.0*sum(ok)/nullif(sum(ok+wrong),0)) as accuracy
      from activity where day between today-p_days+1 and today
    ), cohort as (
      -- Exclude yesterday and today: the full next day must have ended.
      select user_id,min(day) as first_day from activity group by user_id
      having min(day) between today-p_days+1 and today-2
    ), retention as (
      select count(*) as eligible, count(*) filter(where exists(
        select from activity a where a.user_id=c.user_id and a.day=c.first_day+1
      )) as returned from cohort c
    ), scores as (
      select lesson_id, count(*) as answered, count(*) filter(where wrong) as missed
      from steps where solved or wrong group by lesson_id
    ), latest as (
      select distinct on (s.user_id,s.attempt_id) s.lesson_id,s.step_no,
        a.attempt_id is not null as finished,
        a.attempt_id is null and s.last_at<=now()-interval '24 hours' as interrupted
      from steps s left join public.lesson_attempts a
        on a.user_id=s.user_id and a.attempt_id=s.attempt_id and a.lesson_id=s.lesson_id
      order by s.user_id,s.attempt_id,s.step_no desc
    ), lessons as (
      select lesson_id, count(*) as attempts, count(*) filter(where finished) as completed,
        count(*) filter(where interrupted) as stopped
      from latest group by lesson_id
    ), stops as (
      select lesson_id,step_no,count(*) as n from latest where interrupted group by lesson_id,step_no
    ), hardest as (
      select lesson_id,task_id,count(*) as answered,count(*) filter(where wrong) as missed
      from steps where solved or wrong group by lesson_id,task_id having bool_or(wrong)
      order by missed desc, answered asc,lesson_id,task_id limit 12
    )
    select jsonb_build_object(
      'learners',learners,'completed',completed,'accuracy',accuracy,
      'eligible',eligible,'returned',returned,
      'lessons',coalesce((select jsonb_agg(jsonb_build_object(
        'lesson',l.lesson_id,'attempts',l.attempts,'completed',l.completed,'stopped',l.stopped,
        'step',s.step_no,'stepStops',s.n,
        'answered',coalesce(sc.answered,0),'missed',coalesce(sc.missed,0)
      ) order by l.stopped desc,l.attempts desc,l.lesson_id)
      from lessons l left join scores sc using(lesson_id) left join lateral (
        select step_no,n from stops where lesson_id=l.lesson_id order by n desc, step_no limit 1
      ) s on true),'[]'::jsonb),
      'tasks',coalesce((select jsonb_agg(jsonb_build_object(
        'lesson',lesson_id,'task',task_id,'answered',answered,'missed',missed
      ) order by missed desc,answered,lesson_id,task_id) from hardest),'[]'::jsonb)
    ) from totals cross join retention
  );
end $$;
revoke all on function public.editor_analytics(integer) from public,anon;
grant execute on function public.editor_analytics(integer) to authenticated;

-- Keep reset semantics for existing profiles and the new steps.
create or replace function public.fn_reset_progress() returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not authenticated'; end if;
  delete from bot_private.lesson_steps where user_id=uid;
  delete from bot_private.answers where user_id=uid;
  delete from bot_private.activity where user_id=uid;
  delete from public.user_progress where user_id=uid;
  delete from public.daily_xp where user_id=uid;
  delete from public.word_errors where user_id=uid;
  update public.profiles set xp=0, hearts=20, hearts_updated_at=now(),
    streak=0, last_active_date=null where id=uid;
end $$;

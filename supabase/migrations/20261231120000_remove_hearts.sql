-- Убираем жизни. Старые клиенты могут по-прежнему присылать оба поля.
-- Ревизию прогресса, награды и расписание повторений оставляем без изменений.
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

-- Публичная обёртка проверяет ревизию и сохраняет расписание, цель и состав уроков.
create or replace function bot_private.fn_push_progress(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := auth.uid();
  v_item         jsonb;
  v_key          text;
  v_val          jsonb;
  v_lesson       text;
  v_score        int;
  v_accuracy     int;
  v_new_xp       int;
  v_total_gain   int := 0;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  insert into public.profiles (id) values (v_uid) on conflict (id) do nothing;

  -- Прогресс по урокам. Незнакомые уроки пропускаем: каталог — источник правды.
  for v_item in select * from jsonb_array_elements(coalesce(payload -> 'lessons', '[]'::jsonb)) loop
    v_lesson := coalesce(v_item ->> 'lessonId', '');
    if v_lesson = '' then continue; end if;
    if not exists (select 1 from public.lessons where id = v_lesson) then continue; end if;

    v_score    := greatest(0, least(coalesce((v_item ->> 'score')::int, 0), 100));
    v_accuracy := greatest(0, least(coalesce((v_item ->> 'accuracy')::int, 0), 100));

    -- Урок уже есть на сервере → XP за него начислен, только улучшаем рекорды.
    if exists (
      select 1 from public.user_progress
      where user_id = v_uid and lesson_id = v_lesson
    ) then
      update public.user_progress as up
         set best_score = greatest(up.best_score, v_score),
             accuracy   = greatest(up.accuracy, v_accuracy)
       where up.user_id = v_uid and up.lesson_id = v_lesson;
      continue;
    end if;

    -- Новый урок (пройден офлайн): считаем награду по формуле fn_award_lesson.
    v_new_xp := 10 + case when v_accuracy >= 100 then 5 when v_accuracy >= 80 then 3 else 0 end + 5;

    insert into public.user_progress (user_id, lesson_id, best_score, accuracy, total_xp, completed_count)
    values (v_uid, v_lesson, v_score, v_accuracy, v_new_xp, 1);

    insert into public.daily_xp as dx (user_id, day, xp)
    values (v_uid, current_date, v_new_xp)
    on conflict (user_id, day) do update set xp = dx.xp + excluded.xp;

    v_total_gain := v_total_gain + v_new_xp;
  end loop;

  -- Статистика слов: счётчики наблюдений, не награда.
  for v_key, v_val in select * from jsonb_each(coalesce(payload -> 'wordStats', '{}'::jsonb)) loop
    insert into public.word_errors as we (user_id, word_id, errors, seen, last_error_at)
    values (
      v_uid, v_key,
      greatest(0, least(coalesce((v_val ->> 'errors')::int, 0), 10000)),
      greatest(0, least(coalesce((v_val ->> 'seen')::int, 0), 10000)),
      to_timestamp(greatest(0, coalesce((v_val ->> 'lastErrorAt')::bigint, 0)) / 1000.0)
    )
    on conflict (user_id, word_id) do update
      set errors = greatest(we.errors, excluded.errors),
          seen   = greatest(we.seen, excluded.seen),
          last_error_at = greatest(we.last_error_at, excluded.last_error_at);
  end loop;

  -- dailyXp из payload игнорируется: его ведут только награждающие функции.
  -- Иначе лидерборд накручивается вставкой строки с любым XP.

  -- Начисляем XP за офлайн-уроки и обновляем серию (если что-то пришло).
  if v_total_gain > 0 then
    perform public.fn_register_activity(v_uid);

    update public.profiles as p
       set xp = p.xp + v_total_gain
     where p.id = v_uid;
  end if;

  return public.fn_fetch_progress();
end $$;

revoke all on function bot_private.fn_push_progress(jsonb) from public, anon, authenticated;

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
  update public.profiles set daily_goal=null, xp=0,
    streak=0, last_active_date=null where id=uid;
end $$;

drop function if exists public.fn_hearts_now(int, timestamptz, timestamptz);
alter table public.profiles
  drop column if exists hearts,
  drop column if exists hearts_updated_at;

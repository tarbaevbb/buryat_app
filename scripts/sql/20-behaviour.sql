-- =====================================================================
-- Функциональные проверки RPC: награды, идемпотентность, сброс.
-- ON_ERROR_STOP=1: любое расхождение останавливает выполнение.
-- =====================================================================

-- Два игрока: «жертва» и «атакующий».
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'player1@buryat.local'),
  ('22222222-2222-2222-2222-222222222222', 'player2@buryat.local')
on conflict (id) do nothing;

insert into public.profiles (id, tg_id, first_name, streak, last_active_date) values
  ('11111111-1111-1111-1111-111111111111', 1, 'Игрок 1', 0, null),
  ('22222222-2222-2222-2222-222222222222', 2, 'Игрок 2', 5, current_date - 10)
on conflict (id) do nothing;

set request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

-- ---------------------------------------------------------------------
-- 1. Награда за урок: 10 базовых + 5 за точность 100% + 5 за рекорд = 20.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  select * into r from public.fn_award_lesson('u1l1', 100, 100);
  if r.xp <> 20 then
    raise exception 'награда за урок: ожидали 20 XP, получили %', r.xp;
  end if;
  if r.streak <> 1 then
    raise exception 'серия после первого урока: ожидали 1, получили %', r.streak;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Повтор того же урока даёт меньше (рекорд не превышен).
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  select * into r from public.fn_award_lesson('u1l1', 100, 100);
  if r.xp >= 20 then
    raise exception 'повтор урока дал столько же XP: %', r.xp;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 3. Награда за выдуманный урок не начисляется.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    perform public.fn_award_lesson('выдуманный-урок', 100, 100);
    raise exception 'награда за несуществующий урок не отклонена';
  exception
    when others then
      if sqlerrm not like '%unknown lesson%' then raise; end if;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 4. Офлайн-прогресс: уроки из снимка начисляют XP по формуле сервера.
--    u4l1 при точности 100 → 20 XP, u4l2 при 60 → 10 + 0 + 5 = 15 XP.
-- ---------------------------------------------------------------------
do $$
declare xp_before int;
declare xp_after int;
declare snap jsonb;
begin
  select xp into xp_before from public.profiles
  where id = '11111111-1111-1111-1111-111111111111';

  snap := public.fn_push_progress(jsonb_build_object(
    'lessons', jsonb_build_array(
      jsonb_build_object('lessonId', 'u4l1', 'score', 100, 'accuracy', 100),
      jsonb_build_object('lessonId', 'u4l2', 'score', 70, 'accuracy', 60),
      jsonb_build_object('lessonId', 'выдуманный', 'score', 100, 'accuracy', 100)
    ),
    'wordStats', '{}'::jsonb,
    'hearts', 4,
    'heartsUpdatedAt', (extract(epoch from now()) * 1000)::bigint
  ));

  xp_after := (snap ->> 'xp')::int;

  if xp_after <> xp_before + 35 then
    raise exception 'офлайн-уроки дали % XP, ожидали %',
      xp_after - xp_before, 35;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Повторная отправка того же снимка ничего не меняет (идемпотентность).
-- ---------------------------------------------------------------------
do $$
declare xp_before int;
declare xp_after int;
begin
  select xp into xp_before from public.profiles
  where id = '11111111-1111-1111-1111-111111111111';

  perform public.fn_push_progress(jsonb_build_object(
    'lessons', jsonb_build_array(
      jsonb_build_object('lessonId', 'u4l1', 'score', 100, 'accuracy', 100),
      jsonb_build_object('lessonId', 'u4l2', 'score', 70, 'accuracy', 60)
    )
  ));

  select xp into xp_after from public.profiles
  where id = '11111111-1111-1111-1111-111111111111';

  if xp_after <> xp_before then
    raise exception 'повторная отправка изменила XP: % → %', xp_before, xp_after;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. Награда за повторение: min(20, 2 + 10 + 3) = 15 при идеальном подходе.
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  select * into r from public.fn_award_review(10, 10, '{}'::jsonb);
  if r.xp <> 15 then
    raise exception 'награда за повторение: ожидали 15, получили %', r.xp;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Снимок прогресса: структура полей должна совпадать с ожиданиями клиента.
-- ---------------------------------------------------------------------
do $$
declare snap jsonb;
begin
  snap := public.fn_fetch_progress();

  if (snap ->> 'xp') is null then raise exception 'в снимке нет xp'; end if;
  if jsonb_typeof(snap -> 'lessons') <> 'array' then
    raise exception 'lessons должно быть массивом, а не %', jsonb_typeof(snap -> 'lessons');
  end if;
  if jsonb_typeof(snap -> 'wordStats') <> 'object' then
    raise exception 'wordStats должно быть объектом';
  end if;
  if jsonb_typeof(snap -> 'dailyXp') <> 'object' then
    raise exception 'dailyXp должно быть объектом';
  end if;
  if (snap -> 'hearts') is null then raise exception 'в снимке нет hearts'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Schedule survives a stale snapshot and an old client without the new fields.
do $$
declare snap jsonb;
begin
  snap := public.fn_push_progress('{"wordStats":{"ger":{"seen":3,"schedule":{"at":1000,"step":3}}}}');
  if snap #>> '{wordStats,ger,schedule,step}' is distinct from '3' then raise exception 'schedule missing'; end if;
  perform public.fn_award_review(0,1,'{"ger":{"seen":4,"errors":1,"schedule":{"at":2000,"step":0}}}');
  perform public.fn_push_progress('{"wordStats":{"ger":{"seen":3,"schedule":{"at":1000,"step":3}}}}');
  perform public.fn_push_progress('{"wordStats":{"ger":{"seen":5}}}');
  snap := public.fn_sync_progress(auth.uid(),0,0,0,0);
  if snap #>> '{wordStats,ger,schedule,step}' is distinct from '0' then raise exception 'lapse lost'; end if;
end $$;

-- 8. Сброс: XP, серия, уроки и статистика очищаются, сердца — полный запас.
-- ---------------------------------------------------------------------
do $$
declare p record;
begin
  perform public.fn_reset_progress();

  select * into p from public.profiles
  where id = '11111111-1111-1111-1111-111111111111';

  if p.xp <> 0 or p.hearts <> 20 or p.streak <> 0 or p.last_active_date is not null then
    raise exception 'сброс неполный: xp=% hearts=% streak=%', p.xp, p.hearts, p.streak;
  end if;

  if exists (select 1 from public.user_progress
             where user_id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'после сброса остались записи об уроках';
  end if;

  if exists (select 1 from public.daily_xp
             where user_id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'после сброса остались записи о XP по дням';
  end if;

  if exists (select 1 from public.word_errors
             where user_id = '11111111-1111-1111-1111-111111111111') then
    raise exception 'после сброса осталась статистика слов';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 9. Лидерборд доступен авторизованному и помечает свою строку.
-- ---------------------------------------------------------------------
do $$
declare rows int;
declare me int;
begin
  select count(*), count(*) filter (where is_me) into rows, me
  from public.fn_leaderboard_week(10);

  if rows = 0 then raise exception 'лидерборд пуст'; end if;
  if me <> 1 then raise exception 'лидерборд не отметил текущего игрока'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. Ограничения целостности: score ≤ 100, сердца ≤ 20.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    insert into public.user_progress (user_id, lesson_id, best_score)
    values ('11111111-1111-1111-1111-111111111111', 'u1l1', 101);
    raise exception 'CHECK на best_score не сработал';
  exception when check_violation then null;
  end;

  begin
    update public.profiles set hearts = 21
    where id = '11111111-1111-1111-1111-111111111111';
    raise exception 'CHECK на hearts не сработал';
  exception when check_violation then null;
  end;
end $$;

select 'проверки поведения RPC пройдены' as result;

-- First completion, lost response, distinct repeat, and weekly ranking.
begin;
insert into auth.users(id,email) values ('aaaa1111-1111-1111-1111-111111111111','attempt@example.test');
set local request.jwt.claim.sub='aaaa1111-1111-1111-1111-111111111111';
do $$
declare
  attempt uuid := gen_random_uuid();
  actor uuid := auth.uid();
begin
  if has_function_privilege('anon','public.fn_award_attempt(uuid,text,integer,uuid)','EXECUTE')
     or has_table_privilege('authenticated','public.lesson_attempts','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
  then raise exception 'invalid attempt permissions'; end if;
  set local role authenticated;
  if public.fn_award_attempt(attempt,'intro1',100,null) <> 20 then raise exception 'first award'; end if;
  if public.fn_award_attempt(attempt,'intro1',100,null) <> 20 then raise exception 'lost response'; end if;
  if public.fn_award_attempt(gen_random_uuid(),'intro1',100,null) <> 16 then raise exception 'repeat'; end if;
  if (select week_xp from public.fn_leaderboard_week(200) where is_me) is distinct from 36
    then raise exception 'ranking mismatch'; end if;
  reset role;
  if (select xp from public.profiles where id=actor) is distinct from 36
     or (select completed_count from public.user_progress where user_id=actor and lesson_id='intro1') is distinct from 2
    then raise exception 'profile mismatch'; end if;
  if public.fn_award_attempt(gen_random_uuid(),'intro2',0,null) <> 11 then raise exception 'zero score'; end if;
  if public.fn_award_attempt(gen_random_uuid(),'intro2',80,null) <> 18 then raise exception 'new record'; end if;
  if public.fn_award_attempt(gen_random_uuid(),'intro2',80,null) <> 14 then raise exception 'equal score'; end if;
  begin
    perform public.fn_award_attempt(attempt,'intro2',100,null);
    raise exception 'attempt reused';
  exception when raise_exception then if sqlerrm <> 'attempt conflict' then raise; end if; end;
end $$;
rollback;

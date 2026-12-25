-- =====================================================================
-- Проверка защиты от накрутки.
--
-- Каждая попытка ниже до введения migration_2_harden_rpc завершалась
-- успешно. Теперь все они должны падать с insufficient_privilege либо
-- просто не менять данные. Если хоть одна пройдёт — прогресс можно
-- накрутить, и это блокирует деплой.
-- =====================================================================

-- «Атакующий»: обычный авторизованный игрок.
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

-- ---------------------------------------------------------------------
-- 1. Подмена uid: испортить серию другому игроку.
--    Было: fn_register_activity принимала любой uuid.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    set local role authenticated;
    perform public.fn_register_activity('11111111-1111-1111-1111-111111111111');
    reset role;
    raise exception 'ошибка защиты: подмена uid прошла';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 2. Прямая правка своего XP в обход наград.
--    Было: политика profiles_update_own разрешала менять любые поля.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    set local role authenticated;
    update public.profiles set xp = 999999
    where id = '22222222-2222-2222-2222-222222222222';
    reset role;
    raise exception 'ошибка защиты: прямое обновление profiles прошло';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 3. Вставка фейкового XP в daily_xp — накрутка лидерборда.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    set local role authenticated;
    insert into public.daily_xp (user_id, day, xp)
    values ('22222222-2222-2222-2222-222222222222', current_date, 999999);
    reset role;
    raise exception 'ошибка защиты: вставка в daily_xp прошла';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 4. Роль anon (её ключ лежит в бандле фронтенда) вызывает RPC.
--    Было: Postgres даёт PUBLIC EXECUTE на новые функции по умолчанию.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    set local role anon;
    perform public.fn_award_lesson('u1l1', 100, 100);
    reset role;
    raise exception 'ошибка защиты: anon вызвал fn_award_lesson';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

do $$
begin
  begin
    set local role anon;
    perform (select payload from (select public.fn_push_progress('{}'::jsonb) as payload) t);
    reset role;
    raise exception 'ошибка защиты: anon вызвал fn_push_progress';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 5. anon читает имена игроков через view лидерборда.
--    Было: view исполняется от владельца и была доступна anon.
-- ---------------------------------------------------------------------
do $$
begin
  begin
    set local role anon;
    perform first_name from public.leaderboard_week;
    reset role;
    raise exception 'ошибка защиты: anon прочитал лидерборд';
  exception
    when insufficient_privilege then reset role;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 6. Накрутка XP через payload снимка.
--    Было: fn_push_progress брала xp из payload через greatest().
-- ---------------------------------------------------------------------
do $$
declare xp_before int;
declare xp_after int;
begin
  select xp into xp_before from public.profiles
  where id = '22222222-2222-2222-2222-222222222222';

  set local role authenticated;
  perform public.fn_push_progress(
    '{"xp": 50000000, "streak": 9999, "dailyXp": {"2026-01-01": 999999}}'::jsonb
  );
  reset role;

  select xp into xp_after from public.profiles
  where id = '22222222-2222-2222-2222-222222222222';

  if xp_after <> xp_before then
    raise exception 'ошибка защиты: XP накручен через payload (% → %)', xp_before, xp_after;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 7. Серия другого игрока не пострадала от попытки подмены.
--    Игрок 2 начинал с серией 5; проверяем, что она осталась прежней.
-- ---------------------------------------------------------------------
do $$
declare s int;
begin
  select streak into s from public.profiles
  where id = '22222222-2222-2222-2222-222222222222';

  if s <> 5 then
    raise exception 'серия игрока 2 изменилась: % вместо 5', s;
  end if;
end $$;

select 'защита от накрутки работает' as result;

-- Editor access is separate from Telegram. No changes survive this test.
begin;
insert into auth.users(id,email) values ('eeeeeeee-1111-1111-1111-111111111111','editor@example.test');
set local request.jwt.claim.sub = 'eeeeeeee-1111-1111-1111-111111111111';
set local request.jwt.claims = '{"email":"editor@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  if has_function_privilege('anon','public.editor_workspace(jsonb,uuid)','EXECUTE')
    or has_table_privilege('authenticated','public.editor_roles','INSERT,UPDATE,DELETE')
    or has_table_privilege('authenticated','public.editor_drafts','SELECT,INSERT,UPDATE,DELETE')
  then raise exception 'editor permission leak'; end if;
  begin
    perform public.editor_workspace();
    raise exception 'uninvited account accepted';
  exception when insufficient_privilege then null; end;
end $$;
insert into public.editor_roles values ('eeeeeeee-1111-1111-1111-111111111111','editor@example.test','teacher');
set local role authenticated;
set local request.jwt.claims = '{"email":"editor@example.test","amr":[{"method":"password"}]}';
do $$ begin
  begin
    perform public.editor_workspace();
    raise exception 'missing OTP accepted';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"email":"editor@example.test","amr":[{"method":"otp"}]}';
do $$
declare
  body jsonb := '{"units":[],"vocab":[],"sentences":[]}';
  rev uuid;
begin
  rev := (public.editor_workspace(body)->>'revision')::uuid;
  if rev is null or public.editor_workspace()->'data' is distinct from body then
    raise exception 'draft not saved';
  end if;
  perform public.editor_workspace(body,rev);
  begin
    perform public.editor_workspace(body,rev);
    raise exception 'stale draft accepted';
  exception when raise_exception then
    if sqlerrm <> 'draft_conflict' then raise; end if;
  end;
end $$;
rollback;

begin;
insert into auth.users(id,email) values
  ('eeeeeeee-1111-1111-1111-111111111111','first@example.test'),
  ('eeeeeeee-2222-2222-2222-222222222222','second@example.test');
insert into public.editor_roles values
  ('eeeeeeee-1111-1111-1111-111111111111','first@example.test','teacher'),
  ('eeeeeeee-2222-2222-2222-222222222222','second@example.test','admin');
set local role authenticated;
set local request.jwt.claim.sub = 'eeeeeeee-1111-1111-1111-111111111111';
set local request.jwt.claims = '{"email":"first@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  perform public.editor_workspace('{"units":[],"vocab":[],"sentences":[]}');
end $$;
set local request.jwt.claim.sub = 'eeeeeeee-2222-2222-2222-222222222222';
set local request.jwt.claims = '{"email":"second@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  if public.editor_workspace()->>'data' is not null then raise exception 'draft leaked'; end if;
end $$;
reset role;
delete from public.editor_roles where email='second@example.test';
set local role authenticated;
do $$ begin
  begin
    perform public.editor_workspace('{"units":[],"vocab":[],"sentences":[]}');
    raise exception 'revoked user saved a draft';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

begin;
insert into auth.users(id,email) values
 ('eeeeeeee-1111-1111-1111-111111111111','owner@example.test'),
 ('eeeeeeee-2222-2222-2222-222222222222','user@example.test');
insert into public.editor_roles values ('eeeeeeee-1111-1111-1111-111111111111','owner@example.test','admin');
set local role authenticated;
set local request.jwt.claim.sub = 'eeeeeeee-1111-1111-1111-111111111111';
set local request.jwt.claims = '{"email":"owner@example.test","amr":[{"method":"password"}]}';
do $$ begin
  if has_function_privilege('anon','public.editor_users(text,text,text,text)','EXECUTE') then
    raise exception 'anonymous admin API'; end if;
  begin
    perform public.editor_users();
    raise exception 'list without OTP';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"email":"owner@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  if public.editor_users('grant','new@example.test','teacher') <> '"missing_account"'::jsonb then
    raise exception 'missing invitation'; end if;
  perform public.editor_users('grant',' User@Example.test ','teacher');
  if public.editor_users()->0->>'self' <> 'true' then raise exception 'self not marked'; end if;
  begin
    perform public.editor_users('revoke','owner@example.test',null,'admin');
    raise exception 'self revoked';
  exception when raise_exception then if sqlerrm <> 'cannot_change_self' then raise; end if; end;
  begin
    perform public.editor_users('role','user@example.test','teacher','admin');
    raise exception 'stale role accepted';
  exception when raise_exception then if sqlerrm <> 'role_conflict' then raise; end if; end;
end $$;
set local request.jwt.claim.sub = 'eeeeeeee-2222-2222-2222-222222222222';
set local request.jwt.claims = '{"email":"user@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  begin
    perform public.editor_users();
    raise exception 'teacher read list';
  exception when insufficient_privilege then null; end;
  begin
    perform public.editor_users('role','user@example.test','admin','teacher');
    raise exception 'teacher promoted self';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub = 'eeeeeeee-1111-1111-1111-111111111111';
set local request.jwt.claims = '{"email":"owner@example.test","amr":[{"method":"otp"}]}';
do $$ begin
  perform public.editor_users('role','user@example.test','admin','teacher');
  perform public.editor_users('revoke','user@example.test',null,'admin');
  if public.editor_users() @> '[{"email":"user@example.test"}]' then raise exception 'failed revoke'; end if;
end $$;
rollback;

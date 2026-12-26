begin;
insert into auth.users(id,email) values('01111111-0000-4000-a000-000000000000','teacher@example.org');
insert into public.editor_roles(user_id,email,role) values ('01111111-0000-4000-a000-000000000000','teacher@example.org','teacher');
set local request.jwt.claim.sub='01111111-0000-4000-a000-000000000000';
set local role authenticated;
do $$
begin
  if has_function_privilege('anon','public.can_upload_voice()','EXECUTE') then raise exception 'anon access'; end if;
  begin
    insert into storage.objects values ('buryat-voices','cloud/'||gen_random_uuid()||'.wav');
    raise exception 'no OTP';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"email":"teacher@example.org","amr":[{"method":"otp"}]}',true);
  insert into storage.objects values ('buryat-voices','cloud/'||gen_random_uuid()||'.wav');
  begin
    insert into storage.objects values ('buryat-voices','cloud/index.html');
    raise exception 'bad object key';
  exception when insufficient_privilege then null; end;
  delete from storage.objects where bucket_id='buryat-voices';
  if found then raise exception 'editor removed a published voice'; end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
    insert into storage.objects values ('buryat-voices','cloud/'||gen_random_uuid()||'.wav');
    raise exception 'learner upload';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

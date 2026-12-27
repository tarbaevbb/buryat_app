begin;
do $$
declare
  student uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  teacher uuid := gen_random_uuid();
  attempt uuid := gen_random_uuid();
  ticket uuid := gen_random_uuid();
  invite uuid;
  state jsonb;
  reports jsonb;
  f text;
begin
  foreach f in array array['fn_award_material(uuid,text,int,uuid,jsonb)','fn_review_attempt(uuid,int,int,uuid)',
    'report_course_error(uuid,text,text,text,text)','editor_reports(boolean,uuid)','friend_scores(text,uuid)'] loop
    if has_function_privilege('anon','public.'||f,'execute') or
      not has_function_privilege('authenticated','public.'||f,'execute') then raise exception 'RPC grants %',f; end if;
  end loop;
  insert into auth.users(id,email) values(student,'learn@buryat.local'),(peer,'peer@buryat.local'),(teacher,'teacher@reports.test');
  insert into public.profiles(id,tg_id) values(student,744123121),(peer,744123122);
  insert into public.bot_settings(chat_id,zone) values(744123121,'Europe/Moscow');
  perform set_config('request.jwt.claim.sub',student::text,true);
  perform public.fn_award_material(attempt,'intro1',100,null,'{"version":"abc","words":["a","b","c","d","e"]}');
  state := public.fn_push_progress('{"dailyGoal":40,"lessons":[{"lessonId":"intro1","material":{"version":"def","words":["a","b","c","d","e","f","g","h"]}}]}');
  if not state @> '{"xp":20,"dailyGoal":40,"goalProgress":{"xp":20},"lessons":[{"lessonId":"intro1","material":{"version":"def","words":["h"]}}]}'
    then raise exception 'material not stored %',state; end if;
  perform public.fn_push_progress('{"lessons":[{"lessonId":"intro1","material":{"version":"def","exerciseVersion":2,"words":["h"]}}]}');
  perform public.fn_push_progress('{"lessons":[{"lessonId":"intro1","material":{"version":"abc","words":["a","b","c","d","e"]}}]}');
  state := public.fn_sync_progress(gen_random_uuid(),0,0,0,0);
  if not state @> '{"xp":20,"lessons":[{"lessonId":"intro1","material":{"version":"def","words":["a","b","c","d","e","f","g","h"]}}]}'
    then raise exception 'older device replaced coverage %',state; end if;
  if not state @> '{"lessons":[{"lessonId":"intro1","material":{"exerciseVersion":2}}]}'
    then raise exception 'older device replaced exercise revision %',state; end if;
  if public.fn_review_attempt(attempt,10,10,null)<>15 then raise exception 'review reward'; end if;
  perform public.fn_review_attempt(attempt,10,10,null);
  if (public.fn_fetch_progress()->>'xp')::int <>35 then raise exception 'duplicate review'; end if;
  if (public.bot_report(744123121,'Europe/Moscow')->>'goal')::boolean then raise exception 'premature goal'; end if;
  perform public.fn_review_attempt(gen_random_uuid(),1,1,null);
  if not (public.bot_report(744123121,'Europe/Moscow')->>'goal')::boolean then raise exception 'missed goal'; end if;
  perform public.report_course_error(ticket,'intro1','select:test','a23','comment');
  perform public.report_course_error(ticket,'intro1','select:test','a23','comment');
  begin
    perform public.editor_reports();
    raise exception 'student read reports';
  exception when insufficient_privilege then null; end;
  invite := (public.friend_scores('invite')->>'code')::uuid;
  if jsonb_array_length(public.friend_scores()->'rows')<>1 then raise exception 'peer visible before consent'; end if;
  perform set_config('request.jwt.claim.sub',peer::text,true);
  if jsonb_array_length(public.friend_scores('accept',invite)->'rows')<>2 then raise exception 'friend acceptance'; end if;
  begin
    perform public.friend_scores('accept',invite);
    raise exception 'code reused';
  exception when others then if sqlerrm <> 'invalid_invite' then raise; end if; end;
  perform public.friend_scores('remove',student);
  perform set_config('request.jwt.claim.sub',student::text,true);
  if jsonb_array_length(public.friend_scores()->'rows')<>1 then raise exception 'friend removal'; end if;
  perform public.fn_reset_progress();
  if exists(select from bot_private.review_receipts where user_id=student)
     or public.fn_fetch_progress()->>'dailyGoal' is not null then raise exception 'reset failed'; end if;
  insert into public.editor_roles(user_id,email,role) values(teacher,'teacher@reports.test','teacher');
  perform set_config('request.jwt.claim.sub',teacher::text,true);
  perform set_config('request.jwt.claims','{"email":"teacher@reports.test","amr":[{"method":"otp"}]}',true);
  reports := public.editor_reports();
  if jsonb_array_length(reports)<>1 or reports->0 ? 'student' or not reports @> '[{"version":"a23","task":"select:test","comment":"comment"}]'
    then raise exception 'editor inbox %',reports; end if;
  perform public.editor_reports(false,ticket);
  if jsonb_array_length(public.editor_reports(true))<>1 then raise exception 'report resolution'; end if;
end $$;
rollback;

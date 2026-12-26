begin;
do $$
declare uid uuid := gen_random_uuid(); report jsonb;
begin
  if has_function_privilege('authenticated','public.bot_report(bigint,text)','execute')
     or has_table_privilege('anon','public.bot_settings','select')
     or has_table_privilege('authenticated','public.bot_deliveries','insert')
     or public.bot_check_schedule('bad') then raise exception 'bot permissions'; end if;
  insert into auth.users(id) values(uid);
  insert into public.profiles(id,tg_id) values(uid,999888777);
  insert into public.bot_settings(chat_id) values (999888777);
  if exists(select from public.bot_settings where reminder or daily_word or weekly or achievements) then raise exception 'opt in'; end if;
  perform set_config('request.jwt.claim.sub',uid::text,true);
  perform public.fn_award_lesson('intro1',100,100);
  insert into public.word_errors(user_id,word_id,seen) values(uid,'ger',2);
  update public.user_progress set accuracy=100 where user_id=uid;
  -- Облачная история до включения отчётов. Обычная синхронизация не теряет её.
  delete from bot_private.activity where user_id=uid;
  report := public.bot_report(999888777,'Asia/Irkutsk');
  if not (report @> '{"lessons":1,"words":1,"xp":20,"known":1,"overallAccuracy":null,"accuracy":null}') then
    raise exception 'missing history %',report;
  end if;
  if has_function_privilege('anon','public.fn_sync_progress(uuid,int,int,int,int)','execute') then
    raise exception 'anonymous counter access'; end if;
  perform public.fn_sync_progress(uid,5,1,0,0);
  perform public.fn_sync_progress(uid,5,1,0,0);
  if not (public.bot_report(999888777,'UTC') @> '{"overallAccuracy":83,"accuracy":null}') then
    raise exception 'import'; end if;
  perform public.fn_sync_progress(uid,5,1,2,0);
  perform public.fn_sync_progress(uid,5,1,1,0);
  if not (public.fn_sync_progress(uid,5,1,2,0) @> '{"totalExercises":8,"totalMistakes":1}') then
    raise exception 'counter retry'; end if;
  perform public.fn_award_review(1,1,'{}');
  report := public.bot_report(999888777,'Asia/Irkutsk');
  if not (report @> '{"done":["intro1"],"lessons":1,"xp":26,"words":1,"accuracy":100,"overallAccuracy":88,"goal":true}') then
    raise exception 'bot report %',report;
  end if;
  update public.profiles set created_at=now()-interval '10 days' where id=uid;
  update public.word_errors set first_seen_at=null where user_id=uid;
  update public.word_errors set seen=seen+1 where user_id=uid;
  report := public.bot_report(999888777,'UTC');
  if not (report @> '{"lessons":0,"words":0,"known":1,"xp":26}') then raise exception 'week %',report; end if;
  update public.profiles set progress_revision=uid where id=uid;
  begin
    perform public.fn_push_progress('{"lessons":[{"lessonId":"intro2"}]}');
    raise exception 'accepted stale snapshot';
  exception when raise_exception then
    if sqlerrm <> 'progress revision changed' then raise; end if;
  end;
  if (public.fn_sync_progress(uid,0,0,2,0)->>'progressRevision')::uuid is distinct from uid then
    raise exception 'missing revision'; end if;
  perform public.fn_push_progress(jsonb_build_object('progressRevision',uid));
  perform public.fn_reset_progress();
  if not (public.bot_report(999888777,'UTC') @> '{"lessons":0,"words":0,"xp":0,"goal":false,"overallAccuracy":null}') then raise exception 'bot reset'; end if;
end $$;
rollback;

begin;
do $$
declare
  learner uuid := gen_random_uuid();
  visitor uuid := gen_random_uuid();
  teacher uuid := gen_random_uuid();
  attempt uuid := gen_random_uuid();
  report jsonb;
  payload jsonb;
  today date := (now() at time zone 'Asia/Irkutsk')::date;
begin
  if has_function_privilege('anon','public.editor_analytics(integer)','execute')
     or has_function_privilege('anon','public.record_lesson_steps(jsonb)','execute')
     or has_table_privilege('authenticated','bot_private.lesson_steps','select,insert,update,delete')
     then raise exception 'lesson analytics grants'; end if;

  insert into auth.users(id,email) values (learner,'student@buryat.local'),(teacher,'teacher@school.test'),
    (visitor,'visitor@buryat.local');
  insert into public.profiles(id,tg_id) values(learner,789456123),(visitor,789456124);
  insert into public.editor_roles(user_id,email,role) values(teacher,'teacher@school.test','teacher');
  perform set_config('request.jwt.claim.sub',learner::text,true);
  begin
    perform public.editor_analytics();
    raise exception 'learner saw report';
  exception when insufficient_privilege then null;
  end;
  insert into bot_private.activity(user_id,at_time,ok,wrong) values
    (learner,((today-3)::timestamp at time zone 'Asia/Irkutsk'),1,1),
    (learner,((today-2)::timestamp at time zone 'Asia/Irkutsk'),2,0);
  payload := jsonb_build_array(jsonb_build_object('attempt',attempt,'lesson','intro1',
    'task','select:mendee_greet','position',1,'wrong',true,'solved',true,
    'at',(extract(epoch from now()-interval '25 hours')*1000)::bigint));
  perform public.record_lesson_steps(payload);
  perform public.record_lesson_steps(payload);
  perform public.record_lesson_steps(jsonb_set(payload,'{0,wrong}','false'::jsonb));

  -- An opened step must not affect accuracy. Ignore unrecognised or outdated input.
  perform set_config('request.jwt.claim.sub',visitor::text,true);
  perform public.record_lesson_steps(jsonb_build_array(
    jsonb_build_object('attempt',gen_random_uuid(),'lesson','intro2','position',1,'task','match',
      'at',(extract(epoch from now())*1000)::bigint,'wrong',false,'solved',false),
    jsonb_set(payload->0,'{task}','"arbitrary input"'),
    jsonb_set(payload->0,'{at}','1000'),
    jsonb_set(payload->0,'{lesson}','"unknown_lesson"')
  ));
  if (select count(*) from bot_private.lesson_steps where user_id=visitor)<>1 then
    raise exception 'invalid analytics data accepted';
  end if;

  perform set_config('request.jwt.claim.sub',teacher::text,true);
  begin
    perform public.editor_analytics();
    raise exception 'editor without OTP saw report';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"email":"teacher@school.test","amr":[{"method":"otp"}]}',true);
  report := public.editor_analytics();
  if not report @> '{"learners":2,"eligible":1,"returned":1,"accuracy":75,
      "lessons":[{"lesson":"intro1","stopped":1,"step":1,"attempts":1,"answered":1,"missed":1},
        {"lesson":"intro2","stopped":0,"attempts":1,"answered":0,"missed":0}],
      "tasks":[{"task":"select:mendee_greet","missed":1,"answered":1}]}'::jsonb
     or report::text like '%'||learner::text||'%' or report::text like '%'||attempt::text||'%'
    then raise exception 'invalid analytics %',report; end if;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  perform public.fn_award_attempt(attempt,'intro1',80,null);
  perform set_config('request.jwt.claim.sub',teacher::text,true);
  if not public.editor_analytics(30) @> '{"lessons":[{"lesson":"intro1","stopped":0,"completed":1}]}'::jsonb
    then raise exception 'completed attempt still interrupted'; end if;
  delete from public.editor_roles where user_id=teacher;
  begin
    perform public.editor_analytics();
    raise exception 'revoked editor saw report';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',learner::text,true);
  perform public.fn_reset_progress();
  if exists(select from bot_private.lesson_steps where user_id=learner) then
    raise exception 'analytics remained after reset';
  end if;
end $$;
rollback;

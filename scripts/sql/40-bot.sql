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

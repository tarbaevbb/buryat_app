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
  report := public.bot_report(999888777,'Asia/Irkutsk');
  if not (report @> '{"done":["intro1"],"lessons":1,"xp":20,"words":1,"accuracy":100,"goal":true}') then
    raise exception 'bot report %',report;
  end if;
  perform public.fn_reset_progress();
  if not (public.bot_report(999888777,'UTC') @> '{"lessons":0,"words":0,"xp":0,"goal":false}') then raise exception 'bot reset'; end if;
end $$;
rollback;

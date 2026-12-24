-- Выполнять один раз после публикации telegram-bot для проекта buryat-app.
create extension if not exists pg_cron;
create extension if not exists pg_net;
create or replace function bot_private.dispatch() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from bot_private.activity where at_time < now() - interval '9 days';
  delete from public.bot_deliveries where created_at < now() - interval '9 days'
    and key not like '%/achievements/%';
  if not exists (
    select from public.bot_settings
    where (reminder or daily_word or weekly or achievements)
      and (now() at time zone zone)::time - send_time >= interval '0'
      and (now() at time zone zone)::time - send_time < interval '15 minutes'
  ) then return; end if;
  perform net.http_post(
    url := 'https://hhzirdxijipjbrsimtec.supabase.co/functions/v1/telegram-bot/tick',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-schedule-key',(select secret from bot_private.scheduler)),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end $$;
revoke all on function bot_private.dispatch() from public, anon, authenticated;
select cron.schedule('buryat-bot','*/5 * * * *','select bot_private.dispatch()');

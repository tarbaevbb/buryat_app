-- Доступ к настройкам и отчётам имеет только серверный обработчик.
create table if not exists public.bot_settings (
  chat_id bigint primary key check (chat_id > 0),
  zone text not null default 'Asia/Irkutsk',
  send_time time not null default '19:00',
  reminder boolean not null default false,
  daily_word boolean not null default false,
  weekly boolean not null default false,
  achievements boolean not null default false
);
create table if not exists public.bot_deliveries (
  key text primary key,
  created_at timestamptz not null default now()
);
alter table public.bot_settings enable row level security;
alter table public.bot_deliveries enable row level security;
revoke all on public.bot_settings, public.bot_deliveries from public, anon, authenticated;
grant select, insert, update, delete on public.bot_settings, public.bot_deliveries to service_role;

-- updated_at урока меняется даже при синхронизации без прохождения.
-- Фиксируем фактические изменения счётчиков с начала работы бота.
create schema if not exists bot_private;
revoke all on schema bot_private from public, anon, authenticated;
create table if not exists bot_private.activity (
  user_id uuid not null references public.profiles(id) on delete cascade,
  at_time timestamptz not null default now(),
  lesson text, word text, xp integer, accuracy integer
);
create index if not exists bot_activity_time on bot_private.activity(user_id, at_time);

create or replace function bot_private.capture() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from bot_private.activity where user_id = old.user_id;
    return old;
  end if;
  if tg_table_name = 'user_progress' then
    if new.completed_count > coalesce(old.completed_count,0) then
      insert into bot_private.activity(user_id, lesson, accuracy)
      values(new.user_id,new.lesson_id,new.accuracy);
    end if;
  elsif tg_table_name = 'word_errors' then
    if new.seen > coalesce(old.seen,0) then
      insert into bot_private.activity(user_id, word) values(new.user_id,new.word_id);
    end if;
  elsif new.xp > coalesce(old.xp,0) then
    insert into bot_private.activity(user_id,xp) values(new.user_id,new.xp-coalesce(old.xp,0));
  end if;
  return new;
end $$;

drop trigger if exists bot_lesson on public.user_progress;
create trigger bot_lesson after insert or update of completed_count on public.user_progress
for each row execute function bot_private.capture();
drop trigger if exists bot_word on public.word_errors;
create trigger bot_word after insert or update of seen on public.word_errors
for each row execute function bot_private.capture();
drop trigger if exists bot_xp on public.daily_xp;
create trigger bot_xp after insert or update of xp or delete on public.daily_xp
for each row execute function bot_private.capture();

create or replace function public.bot_report(p_chat bigint, p_zone text)
returns jsonb language sql stable security definer set search_path = '' as $$
  with player as (select * from public.profiles where tg_id=p_chat),
  days as (select (now() at time zone p_zone)::date as today),
  recent as (
    select a.*, (a.at_time at time zone p_zone)::date as local_day
    from bot_private.activity a join player p on p.id=a.user_id
    where a.at_time >= now() - interval '8 days'
  )
  select jsonb_build_object(
    'done', coalesce((select jsonb_agg(lesson_id) from public.user_progress u join player p on p.id=u.user_id where completed_count>0),'[]'),
    'streak',coalesce((select streak from player),0),
    'total',coalesce((select xp from player),0),
    'goal',exists(select from recent,days where local_day=today and xp>0),
    'lessons',count(lesson),
    'words',count(distinct word),
    'accuracy',round(avg(accuracy)),
    'xp',coalesce(sum(xp),0)
  ) from recent,days where local_day between today-6 and today
$$;
revoke all on function public.bot_report(bigint,text) from public, anon, authenticated;
grant execute on function public.bot_report(bigint,text) to service_role;

-- Периодический вызов выполняется только для подписчиков.
create table if not exists bot_private.scheduler (
  id boolean primary key default true check(id),
  secret text not null default gen_random_uuid()::text || gen_random_uuid()::text
);
insert into bot_private.scheduler default values on conflict do nothing;
create or replace function public.bot_check_schedule(p_secret text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select from bot_private.scheduler where secret=p_secret)
$$;
revoke all on function public.bot_check_schedule(text) from public, anon, authenticated;
grant execute on function public.bot_check_schedule(text) to service_role;

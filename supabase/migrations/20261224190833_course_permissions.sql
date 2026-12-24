-- Эту таблицу читает только владелец схемы при применении миграций.
alter table public.course_id_migrations enable row level security;
revoke all on public.course_id_migrations from public, anon, authenticated;

-- Убираем дополнительные права, выданные облачными настройками по умолчанию.
revoke all on public.lessons from public, anon, authenticated;
grant select on public.lessons to authenticated;

-- При адресном исправлении профиля меняем ревизию в той же транзакции.
-- Старые клиенты не могут залить поверх исправления устаревший снимок.
alter table public.profiles add column if not exists progress_revision uuid;

-- Сохраняем существующую реализацию подсчёта наград и счётчиков без копирования.
do $$
begin
  if to_regprocedure('bot_private.fn_push_progress(jsonb)') is null then
    alter function public.fn_push_progress(jsonb) set schema bot_private;
  end if;
  if to_regprocedure('bot_private.fn_sync_progress(uuid,int,int,int,int)') is null then
    alter function public.fn_sync_progress(uuid,int,int,int,int) set schema bot_private;
  end if;
end $$;
revoke all on function bot_private.fn_push_progress(jsonb),
  bot_private.fn_sync_progress(uuid,int,int,int,int) from public,anon,authenticated;

create or replace function public.fn_sync_progress(p_source uuid, p_imported_ok int,
  p_imported_wrong int, p_ok int, p_wrong int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare revision uuid;
begin
  select progress_revision into revision from public.profiles where id=auth.uid() for share;
  -- В исправленный профиль больше не переносим старые ответы без дат.
  return bot_private.fn_sync_progress(p_source,
    case when revision is null then p_imported_ok else 0 end,
    case when revision is null then p_imported_wrong else 0 end,
    p_ok,p_wrong) || jsonb_build_object('progressRevision',revision);
end $$;

create or replace function public.fn_push_progress(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare revision uuid;
begin
  select progress_revision into revision from public.profiles where id=auth.uid() for update;
  if revision is not null and revision::text is distinct from payload->>'progressRevision' then
    raise exception 'progress revision changed';
  end if;
  return bot_private.fn_push_progress(payload);
end $$;
revoke all on function public.fn_push_progress(jsonb),
  public.fn_sync_progress(uuid,int,int,int,int) from public,anon;
grant execute on function public.fn_push_progress(jsonb),
  public.fn_sync_progress(uuid,int,int,int,int) to authenticated;

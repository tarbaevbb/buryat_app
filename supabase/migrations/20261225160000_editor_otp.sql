-- Only the project owner provisions editors. A student JWT is never enough.
create table if not exists public.editor_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email = lower(trim(email)) and email not like '%@buryat.local'),
  role text not null check (role in ('teacher','admin'))
);
create table if not exists public.editor_drafts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  content jsonb not null check (jsonb_typeof(content) = 'object'),
  updated_at timestamptz not null default now()
);
alter table public.editor_roles enable row level security;
alter table public.editor_drafts enable row level security;
revoke all on public.editor_roles, public.editor_drafts from public, anon, authenticated;

-- Read by default. Writes require the revision the editor loaded.
create or replace function public.editor_workspace(p_content jsonb default null, p_revision uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  editor_role text;
  draft public.editor_drafts%rowtype;
  claims jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
  select r.role into editor_role from public.editor_roles r
    join auth.users u on u.id = r.user_id and lower(u.email) = r.email
    where r.user_id = uid and r.email = lower(claims->>'email')
      and (claims->'amr') @> '[{"method":"otp"}]'::jsonb;
  if editor_role is null then
    raise insufficient_privilege using message = 'editor_access_denied';
  end if;
  if p_content is null then
    select * into draft from public.editor_drafts where user_id = uid;
  else
    if octet_length(p_content::text) > 2000000 or
       not (p_content ?& array['units','vocab','sentences']) or
       jsonb_typeof(p_content->'units') <> 'array' or
       jsonb_typeof(p_content->'vocab') <> 'array' or
       jsonb_typeof(p_content->'sentences') <> 'array' then
      raise exception 'invalid_draft';
    end if;
    if p_revision is null then
      insert into public.editor_drafts(user_id, content) values(uid, p_content)
        on conflict do nothing returning * into draft;
    else
      update public.editor_drafts set content = p_content, revision = gen_random_uuid(), updated_at = now()
        where user_id = uid and revision = p_revision returning * into draft;
    end if;
    if not found then raise exception 'draft_conflict'; end if;
  end if;
  return jsonb_build_object('role', editor_role, 'revision', draft.revision, 'data', draft.content);
end $$;
revoke all on function public.editor_workspace(jsonb,uuid) from public, anon, authenticated;
grant execute on function public.editor_workspace(jsonb,uuid) to authenticated;

-- The caller's own JWT is required even when the request comes through the invite function.
create or replace function public.editor_users(
  p_action text default 'list', p_email text default null,
  p_role text default null, p_expected text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  claims jsonb := nullif(current_setting('request.jwt.claims',true),'')::jsonb;
  address text := lower(trim(p_email));
  target uuid;
begin
  -- Serialize concurrent role changes so two admins cannot revoke each other simultaneously.
  if p_action <> 'list' then
    lock table public.editor_roles in share row exclusive mode;
  end if;
  if not exists (
    select 1 from public.editor_roles r join auth.users u on u.id = r.user_id
    where r.user_id = actor and r.role = 'admin' and r.email = lower(u.email)
      and r.email = lower(claims->>'email') and claims->'amr' @> '[{"method":"otp"}]'::jsonb
  ) then raise insufficient_privilege using message = 'admin_required'; end if;

  if p_action = 'list' then
    return (select jsonb_agg(jsonb_build_object('email', email, 'role', role, 'self', user_id = actor)
      order by (user_id = actor) desc, email) from public.editor_roles);
  end if;

  if address is null or length(address) > 254 or address not similar to '[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+'
     or address like '%@buryat.local' then raise exception 'invalid_editor_email'; end if;
  if address = lower(claims->>'email') then raise exception 'cannot_change_self'; end if;

  if p_action = 'grant' then
    if exists(select 1 from public.editor_roles where email = address) then raise exception 'already_editor'; end if;
    select id into target from auth.users where lower(email) = address;
    if target is null then return '"missing_account"'::jsonb; end if;
    insert into public.editor_roles(user_id,email,role) values(target,address,p_role);
  elsif p_action = 'role' then
    update public.editor_roles set role = p_role
      where email = address and user_id <> actor and role = p_expected;
    if not found then raise exception 'role_conflict'; end if;
  elsif p_action = 'revoke' then
    delete from public.editor_roles where email = address and user_id <> actor and role = p_expected;
    if not found then raise exception 'role_conflict'; end if;
  else raise exception 'unknown_editor_action'; end if;
  return '"ok"'::jsonb;
end $$;
revoke all on function public.editor_users(text,text,text,text) from public,anon,authenticated;
grant execute on function public.editor_users(text,text,text,text) to authenticated;

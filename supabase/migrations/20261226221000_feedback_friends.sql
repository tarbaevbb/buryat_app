-- Student comments are visible only to OTP-authenticated course editors.
create table if not exists bot_private.course_reports (
  id uuid primary key,
  student uuid not null references public.profiles(id) on delete cascade,
  lesson text not null,
  task text not null,
  version text not null,
  comment text not null,
  sent timestamptz not null default now(),
  resolved boolean not null default false
);
create index if not exists reports_by_user on bot_private.course_reports(student,sent);
create index if not exists reports_by_status on bot_private.course_reports(resolved,sent);
alter table bot_private.course_reports enable row level security;
revoke all on bot_private.course_reports from public,anon,authenticated;

create or replace function public.report_course_error(p_id uuid,p_lesson text,p_task text,
  p_version text,p_comment text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  perform 1 from public.profiles where id=actor and tg_id is not null for update;
  if not found then raise insufficient_privilege; end if;
  if p_id is null or coalesce(length(trim(p_comment)),0) not between 1 and 1000
    or coalesce(length(p_task),0) not between 1 and 1500
    or coalesce(p_version,'') !~ '^[0-9a-f]{1,8}$'
    or not exists(select from public.lessons where id=p_lesson)
    then raise exception 'invalid report'; end if;
  if exists(select from bot_private.course_reports where id=p_id and student=actor) then return; end if;
  if (select count(*) from bot_private.course_reports where student=actor and sent>now()-interval '24 hours')>=20
    then raise exception 'report_limit'; end if;
  insert into bot_private.course_reports(id,student,lesson,task,version,comment)
    values(p_id,actor,p_lesson,p_task,p_version,trim(p_comment));
end $$;

create or replace function public.editor_reports(p_resolved boolean default false,p_toggle uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  -- Reuse the same email, active role and OTP checks as the workspace.
  perform public.editor_workspace();
  if p_toggle is not null then
    update bot_private.course_reports set resolved=not p_resolved
      where id=p_toggle and resolved=p_resolved;
  end if;
  return coalesce((select jsonb_agg(row_to_json(r) order by sent desc) from (
    select id,lesson,task,version,comment,sent from bot_private.course_reports
      where resolved=p_resolved order by sent desc limit 100
  ) r),'[]');
end $$;
revoke all on function public.report_course_error(uuid,text,text,text,text),public.editor_reports(boolean,uuid) from public,anon;
grant execute on function public.report_course_error(uuid,text,text,text,text),public.editor_reports(boolean,uuid) to authenticated;

-- Single-use codes expire after a day. A link grants access only to the two participants.
create table if not exists bot_private.friend_invites (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  code uuid unique not null,
  expires timestamptz not null
);
create table if not exists bot_private.friends (
  a uuid references public.profiles(id) on delete cascade,
  b uuid references public.profiles(id) on delete cascade,
  check (a<b), primary key(a,b)
);
create index if not exists friends_by_b on bot_private.friends(b);
alter table bot_private.friends enable row level security;
alter table bot_private.friend_invites enable row level security;
revoke all on bot_private.friend_invites,bot_private.friends from public,anon,authenticated;

create or replace function public.friend_scores(p_action text default 'list',p_value uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); other uuid;
begin
  if not exists(select from public.profiles where id=actor and tg_id is not null)
    then raise insufficient_privilege; end if;
  case p_action
    when 'invite' then
      insert into bot_private.friend_invites values(actor,gen_random_uuid(),now()+interval '1 day')
        on conflict(owner_id) do update set code=excluded.code, expires=excluded.expires;
    when 'cancel' then
      delete from bot_private.friend_invites where owner_id=actor;
    when 'accept' then
      delete from bot_private.friend_invites where code=p_value and owner_id<>actor and expires>now()
        returning owner_id into other;
      if not found then raise exception 'invalid_invite'; end if;
      insert into bot_private.friends values(least(actor,other),greatest(actor,other)) on conflict do nothing;
    when 'remove' then
      delete from bot_private.friends where (a=actor and b=p_value) or (b=actor and a=p_value);
    when 'list' then null;
    else raise exception 'invalid_action';
  end case;
  return jsonb_build_object(
    'code',(select code from bot_private.friend_invites where owner_id=actor and expires>now()),
    'rows',(select jsonb_agg(jsonb_build_object('id',l.user_id,'me',l.user_id=actor,
      'name',coalesce(nullif(l.first_name,''),'Игрок'),'xp',l.week_xp) order by l.week_xp desc,l.user_id)
      from public.leaderboard_week l where l.user_id in (
        select actor union all select a from bot_private.friends where b=actor
        union all select b from bot_private.friends where a=actor))
  );
end $$;
revoke all on function public.friend_scores(text,uuid) from public,anon;
grant execute on function public.friend_scores(text,uuid) to authenticated;

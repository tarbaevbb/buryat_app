-- Only recordings cleared for public playback are uploaded. Draft course data
-- stays in editor_drafts. Replacing an attachment always uses a new filename.
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('buryat-voices','buryat-voices',true,720044,array['audio/wav'])
on conflict (id) do nothing;

create or replace function public.can_upload_voice()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.editor_roles er join auth.users u on u.id=er.user_id
    where er.user_id=auth.uid() and er.email=lower(u.email)
      and er.email=lower(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'email')
      and (nullif(current_setting('request.jwt.claims',true),'')::jsonb->'amr') @> '[{"method":"otp"}]'::jsonb
  );
$$;
revoke all on function public.can_upload_voice() from public,anon;
grant execute on function public.can_upload_voice() to authenticated;

drop policy if exists editor_voice_upload on storage.objects;
create policy editor_voice_upload on storage.objects for insert to authenticated
with check (
  bucket_id='buryat-voices'
  and name ~ '^cloud/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[.]wav$'
  and (select public.can_upload_voice())
);

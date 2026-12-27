-- Preserve completed exercise revisions independently of vocabulary coverage.
create or replace function bot_private.save_material(lesson text, manifest jsonb)
returns void language plpgsql set search_path='' as $$
declare
  previous jsonb;
  ids jsonb;
  exercise_version int;
begin
  if manifest is null or manifest = 'null'::jsonb then return; end if;
  if manifest ? 'exerciseVersion' and
      (jsonb_typeof(manifest->'exerciseVersion') <> 'number'
       or manifest->>'exerciseVersion' !~ '^[1-9][0-9]{0,7}$')
    then raise exception 'invalid exercise version'; end if;
  if jsonb_typeof(manifest->'words') is distinct from 'array'
    or coalesce(manifest->>'version','') !~ '^([0-9a-f]{1,8}|legacy)$'
    or jsonb_array_length(manifest->'words') > 1000
    or exists(select from jsonb_array_elements_text(manifest->'words') w(id)
              where id is null or id !~ '^[a-z0-9_]{1,128}$')
    then raise exception 'invalid lesson material'; end if;
  select material into previous from public.user_progress
    where user_id=auth.uid() and lesson_id=lesson for update;
  if not found then return; end if;
  select coalesce(jsonb_agg(distinct id order by id),'[]') into ids
    from jsonb_array_elements_text(coalesce(previous->'words','[]') || (manifest->'words')) w(id);
  if jsonb_array_length(ids)>1000 then raise exception 'too many words'; end if;
  exercise_version := greatest((previous->>'exerciseVersion')::int, (manifest->>'exerciseVersion')::int, 1);
  -- An older device can contribute words but must never remove newer ones.
  update public.user_progress set material=jsonb_build_object('words',ids,
    'exerciseVersion',exercise_version,
    'version',case when manifest->'words' @> ids then manifest->>'version' else previous->>'version' end)
    where user_id=auth.uid() and lesson_id=lesson;
end $$;
revoke all on function bot_private.save_material(text,jsonb) from public,anon,authenticated;

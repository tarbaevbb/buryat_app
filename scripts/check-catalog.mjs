// Generate the same read-only assertion for Docker, CI and the linked project.
import { readFileSync } from 'node:fs'
import { catalog, file } from './sync-lessons.mjs'

const content = JSON.parse(readFileSync(file, 'utf8'))
catalog(content) // validate IDs and reject duplicates before generating SQL
const rows = content.units.flatMap((unit) =>
  unit.lessons.map((lesson) => ({
    id: lesson.id,
    unit_id: unit.id,
    kind: lesson.kind === 'review' ? 'review' : 'lesson',
  })),
)
console.log(`do $catalog$
declare mismatch text;
begin
  select string_agg(coalesce(c.id, d.id), ', ' order by coalesce(c.id, d.id)) into mismatch
    from jsonb_to_recordset('${JSON.stringify(rows)}'::jsonb) as c(id text, unit_id text, kind text)
    full join public.lessons d on c.id = d.id
    where c.id is null or d.id is null or (c.unit_id,c.kind) is distinct from (d.unit_id,d.kind);
  if mismatch is not null then raise exception 'Каталог расходится с content.json. Уроки %', mismatch; end if;
end $catalog$;`)

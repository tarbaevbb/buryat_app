import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const directory = 'supabase/migrations'
export const file = 'src/data/content.json'
export function catalog(data) {
  const seen = new Set()
  const rows = data.units.flatMap((unit) =>
    unit.lessons.map((l) => {
      if (!/^[a-z0-9_]+$/.test(unit.id) || !/^[a-z0-9_]+$/.test(l.id) || seen.has(l.id))
        throw Error('Неверный ID урока')
      seen.add(l.id)
      return "  ('" + l.id + "', '" + unit.id + "', '" + (l.kind === 'review' ? 'review' : 'lesson') + "')"
    }),
  )
  return (
    'insert into public.lessons (id, unit_id, kind) values\n' +
    rows.sort().join(',\n') +
    '\non conflict (id) do update set unit_id = excluded.unit_id, kind = excluded.kind;\n'
  )
}
export function migration(data) {
  const last = readdirSync(directory)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .at(-1)
  const now = new Date().toISOString().replace(/\D/g, '').slice(0, 14)
  if (last && last.slice(0, 14) >= now)
    throw Error('Проверьте время последней миграции и повторите сохранение')
  const path = directory + '/' + now + '_lessons.sql'
  writeFileSync(path, catalog(data), { flag: 'wx' })
  return path
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = JSON.parse(readFileSync(file, 'utf8'))
  console.log(process.argv.includes('--write') ? migration(data) : catalog(data))
}

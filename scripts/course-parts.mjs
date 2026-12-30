import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { revision, save } from './course-file.mjs'
import { file } from './sync-lessons.mjs'

const groups = { units: 'id', grammar: 'id', workshops: 'unitId' }
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const json = (value) => JSON.stringify(value, null, 2) + '\n'

function filename(id) {
  if (typeof id !== 'string' || !/^[a-z0-9_]+$/.test(id)) throw Error('Некорректный ID')
  return id + '.json'
}

// Порядок разделов и тем влияет на курс, поэтому храним его отдельно от имён файлов.
export function splitCourse(dir, raw) {
  const data = JSON.parse(raw)
  mkdirSync(dir)
  const order = {}
  for (const [group, key] of Object.entries(groups)) {
    if (!data[group]) continue
    mkdirSync(join(dir, group))
    order[group] = data[group].map((item) => {
      writeFileSync(join(dir, group, filename(item[key])), json(item), { flag: 'wx' })
      return item[key]
    })
  }
  for (const bank of ['vocab', 'sentences']) writeFileSync(join(dir, bank + '.json'), json(data[bank]))
  writeFileSync(join(dir, 'index.json'), json({ base: revision(raw), order }))
}

export function assembleCourse(dir, raw) {
  const { base, order } = read(join(dir, 'index.json'))
  if (base !== revision(raw)) throw Error('Курс изменён на диске. Сохраните правки и сравните с новой выгрузкой.')
  const data = JSON.parse(raw)
  for (const [group, key] of Object.entries(groups)) {
    const folder = join(dir, group)
    if (!data[group] && !order[group]) continue
    const ids = order[group]
    const files = readdirSync(folder).filter((name) => name.endsWith('.json'))
    if (!Array.isArray(ids) || ids.length !== files.length || new Set(ids).size !== ids.length)
      throw Error('Проверьте список ' + group + ' в index.json')
    data[group] = ids.map((id) => {
      const path = join(folder, filename(id))
      const item = read(path)
      if (item[key] !== id) throw Error('ID не соответствует имени файла ' + path)
      return item
    })
  }
  for (const bank of ['vocab', 'sentences']) data[bank] = read(join(dir, bank + '.json'))
  return data
}

async function run(mode, dir = 'course.local') {
  const raw = readFileSync(file, 'utf8')
  if (mode === 'split') {
    splitCourse(dir, raw)
    console.log('Курс выгружен в ' + dir)
    return
  }
  if (mode !== 'join') throw Error('Выберите split или join')
  const data = assembleCourse(dir, raw)
  const { createServer } = await import('vite')
  const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null } })
  try {
    const { validate } = await vite.ssrLoadModule('/src/admin/validate.ts')
    const errors = validate(data, JSON.parse(raw))
    if (errors.length) throw Error(errors.join('\n'))
    if (json(data) === raw) return console.log('Проверка пройдена. Изменений нет.')
    const { courseImpact } = await vite.ssrLoadModule('/src/admin/courseImpact.ts')
    for (const notice of courseImpact(JSON.parse(raw), data)) console.log(notice)
    const result = save(raw, data)
    const path = join(dir, 'index.json')
    writeFileSync(path, json({ ...read(path), base: result.revision }))
    console.log('Курс сохранён в ' + file)
    if (result.path) console.log('Создана миграция ' + result.path)
  } finally {
    await vite.close()
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(...process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}

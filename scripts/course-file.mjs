import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { catalog, file, migration } from './sync-lessons.mjs'

export const revision = (raw) => createHash('sha256').update(raw).digest('hex')
export function save(raw, data) {
  const next = JSON.stringify(data, null, 2) + '\n'
  const temp = file + '.tmp'
  writeFileSync(temp, next, { flag: 'wx' })
  let path
  try {
    if (readFileSync(file, 'utf8') !== raw) throw Error('Курс изменён на диске.')
    if (catalog(JSON.parse(raw)) !== catalog(data)) path = migration(data)
    renameSync(temp, file)
    return { revision: revision(next), path }
  } catch (error) {
    if (path) rmSync(path)
    throw error
  } finally {
    rmSync(temp, { force: true })
  }
}

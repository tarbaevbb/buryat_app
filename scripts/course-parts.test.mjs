import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assembleCourse, splitCourse } from './course-parts.mjs'
import { file } from './sync-lessons.mjs'

const raw = readFileSync(file, 'utf8')
let temp
function draft() {
  temp = mkdtempSync(join(tmpdir(), 'buryat-course-'))
  const dir = join(temp, 'draft')
  splitCourse(dir, raw)
  return dir
}
afterEach(() => rmSync(temp, { recursive: true, force: true }))

it('при сборке сохраняет порядок и все данные курса, включая правку одного урока', () => {
  const dir = draft()
  expect(JSON.stringify(assembleCourse(dir, raw), null, 2) + '\n').toBe(raw)
  const expected = JSON.parse(raw)
  const rule = expected.grammar[0]
  rule.tasks[0].explanation += ' Правка'
  writeFileSync(join(dir, 'grammar', rule.id + '.json'), JSON.stringify(rule))
  expect(assembleCourse(dir, raw)).toEqual(expected)
})

it('не перезаписывает черновик и обнаруживает изменения исходника и лишние файлы', () => {
  const dir = draft()
  expect(() => splitCourse(dir, raw)).toThrow()
  expect(() => assembleCourse(dir, raw + ' ')).toThrow('изменён на диске')
  writeFileSync(join(dir, 'units', 'extra.json'), '{}')
  expect(() => assembleCourse(dir, raw)).toThrow('index.json')
})

it('обнаруживает случайную подмену ID в отдельном файле', () => {
  const dir = draft()
  const unit = JSON.parse(raw).units[0]
  writeFileSync(join(dir, 'units', unit.id + '.json'), JSON.stringify({ ...unit, id: 'new' }))
  expect(() => assembleCourse(dir, raw)).toThrow('ID не соответствует')
})

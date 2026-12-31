import { afterEach, beforeEach, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const script = resolve('scripts/check-bundle-size.mjs')
let cwd

beforeEach(() => {
  cwd = mkdtempSync(join(tmpdir(), 'buryat-size-'))
  mkdirSync(join(cwd, 'dist/assets'), { recursive: true })
  writeFileSync(join(cwd, 'dist/index.html'), '<main></main>')
  writeFileSync(join(cwd, 'dist/assets/main.js'), 'console.log(1)')
})
afterEach(() => rmSync(cwd, { recursive: true, force: true }))

function checkSize() {
  return spawnSync(process.execPath, [script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_STEP_SUMMARY: join(cwd, 'summary.md') },
  })
}

it('учитывает вложенные файлы один раз и пишет сводку для CI', () => {
  const result = checkSize()
  expect(result.status, result.stderr).toBe(0)
  expect(result.stdout).toContain('Всего файлов: 2,')
  expect(readFileSync(join(cwd, 'summary.md'), 'utf8')).toContain('.js (1 файл)')
})

it.skipIf(process.platform === 'win32').each(['index.html', 'assets'])(
  'отклоняет символическую ссылку на %s внутри сборки',
  (target) => {
    symlinkSync(target, join(cwd, 'dist/link'))
    const result = checkSize()
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('недопустимый тип файла: link')
  },
)

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const [command, ...args] = process.argv.slice(2)
const home = existsSync('tts.local') && JSON.parse(readFileSync('tts.local', 'utf8')).home
if (!home || typeof home !== 'string') {
  console.error('Укажите каталог Buryat-TTS в поле home файла tts.local.')
  process.exit(1)
}
const check = command === 'check'
const script = home + (check ? '/check.py' : '/course.mjs')
const runtime = check ? home + '/.venv/bin/python' : process.execPath

if (!existsSync(script) || !existsSync(runtime)) {
  console.error('Для этой команды установите Buryat-TTS и его окружение в ' + home + '/.')
  process.exitCode = 1
} else {
  const params = check ? ['-B', script] : [script, command]
  const result = spawnSync(runtime, [...params, ...args], { stdio: 'inherit' })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}

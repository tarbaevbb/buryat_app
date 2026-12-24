// One-time registration after deploying telegram-bot. The bot token stays in Supabase.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'

const project = 'hhzirdxijipjbrsimtec'
const apply = process.argv.includes('--apply')
const cli = process.env.SUPABASE_CLI || 'supabase'
const run = (...args) => execFileSync(cli, [...args, '--remote', '--yes', '--output-format', 'json'], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
})
if (readFileSync('supabase/.temp/project-ref', 'utf8').trim() !== project) {
  throw Error('Проверьте привязку Supabase к buryat-app')
}
const { secrets } = JSON.parse(run('secrets', 'list'))
const names = secrets.map(item => item.name)
if (!names.includes('TELEGRAM_BOT_TOKEN') || names.includes('BOT_SETUP_KEY')) {
  throw Error('Проверьте наличие токена бота и отсутствие незавершённой настройки')
}
const generate = () => randomBytes(32).toString('hex')
const key = generate()
const dir = mkdtempSync(join(tmpdir(), 'buryat-bot-'))
const file = join(dir, 'setup.env')
let installed = false
async function request(path) {
  for (let i = 0; i < 12; i++) {
    const response = await fetch('https://' + project + '.supabase.co/functions/v1/telegram-bot/' + path, {
      method: 'POST', headers: { 'x-setup-key': key }, signal: AbortSignal.timeout(25000),
    })
    if (response.ok) return response.json()
    if (![403, 503].includes(response.status)) throw Error('Telegram bot HTTP ' + response.status)
    await wait(3000)
  }
  throw Error('Настройки функции ещё недоступны')
}
try {
  const values = ['BOT_SETUP_KEY=' + key]
  if (!names.includes('BOT_WEBHOOK_SECRET')) values.push('BOT_WEBHOOK_SECRET=' + generate())
  writeFileSync(file, values.join('\n') + '\n', { mode: 0o600 })
  run('secrets', 'set', '--env-file', file)
  installed = true
  const status = await request('status')
  console.log(status)
  if (apply) {
    if (status.conflict || status.username.toLowerCase() !== 'buryat_learn_bot') throw Error('Другой бот или другой webhook. Регистрация отменена.')
    const result = await request('setup')
    console.log(result)
    if (!result.webhook || !result.accepted || !result.commands.includes('start')) {
      throw Error('Telegram не подтвердил настройки')
    }
    if (!result.menu) console.warn('Общее меню не подтверждено. Бот повторит настройку в личном чате при /start.')
    run('db', 'query', '--file', 'scripts/sql/bot-schedule.sql')
    console.log('Команды, webhook и расписание подключены.')
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
  if (installed) run('secrets', 'unset', 'BOT_SETUP_KEY')
}

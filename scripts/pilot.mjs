import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const { vocab, sentences } = JSON.parse(readFileSync(new URL('../src/data/content.json', import.meta.url)))
const unique = new Set([...vocab, ...sentences].map(item => item.bxr.trim()))
const seconds = vocab.length * 2 + sentences.length * 4
const audio = {
  vocab: vocab.length, sentences: sentences.length, distinctTexts: unique.size,
  seconds, kbps: 64, bytesPerVoice: seconds * 64000 / 8,
}

function supabase(...args) {
  const flags = [...args, '--output-format', 'json']
  const options = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }
  try {
    return JSON.parse(execFileSync(process.env.SUPABASE_CLI || 'supabase', flags, options))
  } catch (error) {
    if (error.code !== 'ENOENT' || process.env.SUPABASE_CLI) throw error
    // Используем уже загруженную версию CLI из кеша npm.
    const cached = ['exec', '--offline', '--package=supabase@3.8.0', '--', 'supabase']
    return JSON.parse(execFileSync('npm', [...cached, ...flags], options))
  }
}

function measure() {
  const { rows } = supabase('db', 'query', '--remote', '--read-only', `
    select now() as measured_at, pg_database_size(current_database()) as db_bytes,
      (select sum(pg_total_relation_size(relid)) from pg_stat_user_tables
       where schemaname='public')::bigint as public_bytes,
      (select count(*) from public.profiles) as profiles,
      (select count(*) from public.user_progress) as lesson_rows,
      (select count(*) from storage.objects) as objects
  `)
  // Только агрегаты. У части ответов нет Content-Length.
  const logs = supabase('logs', '--remote', '--since', '24h', '--sql', `
    select source, count(*) as requests,
      countIf(log_attributes['request.method']='POST') as posts,
      countIf(log_attributes['request.method']='POST' and
        event_message like '%/functions/v1/telegram-auth%') as auth_posts,
      countIf(log_attributes['request.method']='POST' and
        log_attributes['request.path']='/rest/v1/rpc/fn_fetch_progress') as fetch_posts,
      countIf(log_attributes['response.headers.content_length'] != '') as sized,
      sum(toUInt64OrZero(log_attributes['response.headers.content_length'])) as known_response_bytes
    from logs where source in ('edge_logs','function_edge_logs') group by source
  `)
  if (!rows?.[0] || !Array.isArray(logs)) throw new Error('Неизвестный формат отчёта Supabase')
  return { database: rows[0], logs24h: logs }
}

try {
  const metrics = process.argv.includes('--audio-only') ? {} : measure()
  console.log(JSON.stringify({ ...metrics, audio }, null, 2))
} catch (error) {
  console.error('Не удалось снять показатели. Проверьте Supabase CLI, привязку проекта и права чтения.', error.message)
  process.exitCode = 1
}

import { createRemoteJWKSet, jwtVerify } from 'jose'

const issuer = 'https://token.actions.githubusercontent.com'
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'))
const repo = 'tarbaevbb/buryat_app'
const audience = 'buryat-release'
const resultNames = {
  success: 'успех',
  failure: 'ошибка',
  skipped: 'пропущено',
  cancelled: 'отменено',
}
const stages = [
  'workflow',
  'lint',
  'test',
  'build',
  'deno',
  'migrations',
  'secrets',
  'codeql',
  'backend',
  'pages',
  'smoke',
] as const

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const token = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return new Response(null, { status: 401 })
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience,
      algorithms: ['RS256'],
      maxTokenAge: '5m',
      requiredClaims: ['exp'],
    })
    if (
      payload.repository !== repo || payload.repository_id !== '1436059067' ||
      payload.ref !== 'refs/heads/main' ||
      payload.workflow_ref !== repo + '/.github/workflows/ci.yml@refs/heads/main' ||
      !['push', 'workflow_dispatch'].includes(String(payload.event_name)) ||
      typeof payload.sha !== 'string' || !/^[a-f0-9]{40}$/.test(payload.sha) ||
      !/^\d+$/.test(String(payload.run_id))
    ) return new Response(null, { status: 403 })
    const chat = Deno.env.get('RELEASE_CHAT_ID')
    if (!chat) return Response.json({ enabled: false })
    const bot = Deno.env.get('TELEGRAM_BOT_TOKEN')
    if (!bot) return new Response(null, { status: 503 })
    const results = await req.json()
    if (!stages.every((stage) => Object.hasOwn(resultNames, results[stage]))) {
      return new Response(null, { status: 400 })
    }
    const failed = stages.filter((stage) => ['failure', 'cancelled'].includes(results[stage]))
    const success = results.smoke === 'success' && !failed.length
    const message = [
      (success ? '✅ Выпуск проверен' : '❌ Выпуск не завершён') + ' · ' + payload.sha.slice(0, 8),
      'Этап — ' + (failed.join(', ') || (success ? 'smoke' : 'пропущен')),
      'Тесты — ' + resultNames[results.test as keyof typeof resultNames],
      'Приложение https://tarbaevbb.github.io/buryat_app/',
      'Логи https://github.com/' + repo + '/actions/runs/' + payload.run_id,
    ].join('\n')
    const response = await fetch('https://api.telegram.org/bot' + bot + '/sendMessage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: message, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(10000),
    }).catch(() => null)
    if (!response?.ok) return new Response(null, { status: 502 })
    return Response.json({ enabled: true })
  } catch {
    return new Response(null, { status: 403 })
  }
})

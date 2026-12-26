// No long-lived Telegram credentials on the runner.
const oidc = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL)
oidc.searchParams.set('audience', 'buryat-release')
const auth = await fetch(oidc, {
  headers: { Authorization: 'Bearer ' + process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
})
if (!auth.ok) throw Error('GitHub OIDC HTTP ' + auth.status)
const { value } = await auth.json()
const jobs = JSON.parse(process.env.JOBS)
const results = Object.fromEntries(Object.entries(jobs).map(([name, job]) => [name, job.result]))
const response = await fetch('https://hhzirdxijipjbrsimtec.supabase.co/functions/v1/release-notify', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + value, 'Content-Type': 'application/json' },
  body: JSON.stringify(results),
  signal: AbortSignal.timeout(30000),
})
if (!response.ok) throw Error('Оповещение Telegram HTTP ' + response.status)
if (!(await response.json()).enabled) throw Error('Задайте RELEASE_CHAT_ID в Supabase')
console.log('Telegram принял уведомление')

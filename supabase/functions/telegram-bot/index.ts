import { createClient } from '@supabase/supabase-js'
import {
  change,
  clock,
  due,
  milestone,
  type Report,
  type Settings,
  type View,
  view,
} from './bot.ts'

const token = Deno.env.get('TELEGRAM_BOT_TOKEN')
const url = Deno.env.get('SUPABASE_URL')!
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const endpoint = url + '/functions/v1/telegram-bot'
const secret = Deno.env.get('BOT_WEBHOOK_SECRET')
const menu = {
  type: 'web_app',
  text: 'Учиться',
  web_app: { url: 'https://t.me/buryat_learn_bot/learn' },
}
const commands = [
  ['start', 'Открыть меню и начать обучение'],
  ['about', 'О курсе'],
  ['word', 'Слово дня'],
  ['report', 'Итоги за неделю'],
  ['achievements', 'Мои достижения'],
  ['settings', 'Настройки уведомлений'],
  ['stop', 'Отключить все уведомления'],
].map(([command, description]) => ({ command, description }))

class TelegramError extends Error {
  constructor(public code: number) {
    super('Telegram API')
  }
}
async function api(method: string, payload: Record<string, unknown> = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000),
  })
  const body = await response.json()
  if (!body.ok) throw new TelegramError(body.error_code)
  return body.result
}
async function configure(apply: boolean) {
  const me = await api('getMe')
  const hook = await api('getWebhookInfo')
  const conflict = me.username.toLowerCase() !== 'buryat_learn_bot' ||
    (!!hook.url && hook.url !== endpoint)
  let accepted = false
  if (apply && !conflict) {
    await api('setMyCommands', { commands })
    await api('setWebhook', {
      url: endpoint,
      secret_token: secret,
      allowed_updates: ['message', 'callback_query'],
    })
    accepted = await api('setChatMenuButton', { menu_button: JSON.stringify(menu) })
  }
  const state = await api('getWebhookInfo')
  const button = await api('getChatMenuButton')
  return Response.json({
    username: me.username,
    main: !!me.has_main_web_app,
    conflict,
    webhook: state.url === endpoint,
    pending: state.pending_update_count,
    menu: button.web_app?.url === menu.web_app.url,
    accepted,
    menuType: button.type,
    menuText: button.text,
    menuTarget: button.web_app?.url?.split(/[?#]/)[0],
    commands: (await api('getMyCommands')).map((x: { command: string }) => x.command),
  }, { status: conflict && apply ? 409 : 200 })
}
let cachedLinks: { bot: string; app: string } | undefined
async function links() {
  if (cachedLinks) return cachedLinks
  const me = await api('getMe')
  const bot = 'https://t.me/' + me.username
  const short = Deno.env.get('BOT_APP_SHORT_NAME') ||
    (me.username.toLowerCase() === 'buryat_learn_bot' ? 'learn' : '')
  cachedLinks = { bot, app: short ? bot + '/' + short : me.has_main_web_app ? bot : '' }
  return cachedLinks
}

async function once(key: string, work: () => Promise<void>) {
  const { error } = await db.from('bot_deliveries').insert({ key })
  if (error?.code === '23505') return
  if (error) throw error
  try {
    await work()
  } catch (e) {
    await db.from('bot_deliveries').delete().eq('key', key)
    throw e
  }
}
async function report(s: Settings): Promise<Report> {
  const { data, error } = await db.rpc('bot_report', {
    p_chat: s.chat_id,
    p_zone: s.zone,
  })
  if (error) throw error
  return data
}
async function send(chat_id: number, screen: View, message_id?: number) {
  const payload = {
    chat_id,
    message_id,
    text: screen.text,
    reply_markup: { inline_keyboard: screen.rows },
  }
  await api(message_id ? 'editMessageText' : 'sendMessage', payload)
}

async function tick() {
  const now = new Date()
  const { data, error } = await db.from('bot_settings').select('*').or(
    'reminder.eq.true,daily_word.eq.true,weekly.eq.true,achievements.eq.true',
  )
  if (error) throw error
  let failed = 0
  for (const s of (data ?? []) as Settings[]) {
    try {
      const local = clock(s.zone, now)
      const r = await report(s)
      for (const kind of due(s, r, now)) {
        const id = kind === 'achievements' ? milestone(r) : local.date
        await once(`${s.chat_id}/${kind}/${id}`, async () => {
          const { bot, app } = await links()
          await send(s.chat_id, view(kind, s, r, bot, app, now))
        })
      }
    } catch (e) {
      if (e instanceof TelegramError && e.code === 403) {
        await db.from('bot_settings').delete().eq('chat_id', s.chat_id)
      } else failed++
    }
  }
  return Response.json({ failed }, { status: failed ? 503 : 200 })
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  if (!secret || !token) return new Response(null, { status: 503 })
  const deny = () => new Response(null, { status: 403 })
  try {
    const path = new URL(req.url).pathname
    if (path.endsWith('/setup') || path.endsWith('/status')) {
      const key = Deno.env.get('BOT_SETUP_KEY')
      if (!key || req.headers.get('x-setup-key') !== key) return deny()
      return await configure(path.endsWith('/setup'))
    }
    if (path.endsWith('/tick')) {
      const key = req.headers.get('x-schedule-key')
      if (!key || key.length !== 72) return deny()
      const { data, error } = await db.rpc('bot_check_schedule', { p_secret: key })
      if (error || data !== true) return deny()
      return await tick()
    }
    if (req.headers.get('x-telegram-bot-api-secret-token') !== secret) return deny()
    const update = await req.json()
    const callback = update.callback_query
    const message = callback?.message ?? update.message
    const sender = callback?.from ?? message?.from
    const chat_id = message?.chat?.id
    if (
      message?.chat?.type !== 'private' || !Number.isSafeInteger(chat_id) ||
      sender?.id !== chat_id || sender.is_bot || !Number.isSafeInteger(update.update_id)
    ) return new Response('ok')
    const cmd = callback?.data ??
      String(message.text ?? '').split(/[ @]/)[0].replace(/^\//, '')
    if (callback) {
      await api('answerCallbackQuery', { callback_query_id: callback.id }).catch(() => {})
    }
    await once('update/' + update.update_id, async () => {
      const patch = callback || cmd === 'stop' ? change(cmd) : undefined
      const { data, error } = await db.from('bot_settings').upsert(
        { chat_id, ...patch },
        { onConflict: 'chat_id' },
      ).select().single()
      if (error) throw error
      const s = data as Settings
      const { bot, app } = await links()
      const screen = view(
        patch && cmd !== 'stop' ? 'settings' : cmd,
        s,
        await report(s),
        bot,
        app,
      )
      await send(chat_id, screen, callback?.message.message_id)
      if (!callback && cmd === 'start') {
        // Даже если ранее чат использовал индивидуальное меню команд.
        try {
          await api('setChatMenuButton', { chat_id, menu_button: JSON.stringify(menu) })
          const button = await api('getChatMenuButton', { chat_id })
          if (button.web_app?.url === menu.web_app.url) {
            console.info('Private menu confirmed')
          } else console.warn('Private menu not confirmed')
        } catch {
          console.warn('Private menu unavailable')
        }
      }
    })
    return new Response('ok')
  } catch (e) {
    const code = e instanceof TelegramError ? e.code : 500
    console.error('telegram-bot request failed', code)
    return new Response(null, { status: code === 403 || code === 400 ? 200 : 503 })
  }
}
Deno.serve(handler)

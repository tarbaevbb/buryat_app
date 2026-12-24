// =====================================================================
// Supabase Edge Function: telegram-auth
//
// Проверяет Telegram.WebApp.initData по HMAC-SHA256 и выдаёт сессию
// Supabase, привязанную к Telegram-аккаунту.
//
// Секреты:
//   supabase secrets set TELEGRAM_BOT_TOKEN=123:ABC
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY подставляются автоматически
//
// Деплой: supabase functions deploy telegram-auth --no-verify-jwt
//
// Логика проверки подписи живёт в ./initData.ts и покрыта тестами
// (supabase/functions/telegram-auth/initData.test.ts).
// =====================================================================
import { createClient } from '@supabase/supabase-js'
import { passwordFor, verifyInitData } from './initData.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  try {
    const botToken = Deno.env.get('TELEGRAM_BOT_TOKEN')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!botToken || !supabaseUrl || !serviceKey) {
      return json({ error: 'server_not_configured' }, 500)
    }

    const { initData } = (await req.json().catch(() => ({}))) as {
      initData?: string
    }
    if (!initData) return json({ error: 'initData_required' }, 400)

    const verified = await verifyInitData(initData, botToken)
    if (!verified) return json({ error: 'invalid_init_data' }, 401)

    const { user } = verified
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Сессия ученика не должна менять права клиента, записывающего профиль.
    const login = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Локальная часть адреса: настоящая почта не нужна, вход идёт по паролю.
    const email = `tg${user.id}@buryat.local`
    const password = await passwordFor(user.id, serviceKey)
    const profileFields = {
      tg_id: user.id,
      username: user.username ?? null,
      first_name: user.first_name ?? null,
      last_name: user.last_name ?? null,
      photo_url: user.photo_url ?? null,
      language_code: user.language_code ?? null,
    }

    const credentials = { email, password }
    let result = await login.auth.signInWithPassword(credentials)
    if (result.error?.code === 'invalid_credentials') {
      const { error } = await admin.auth.admin.createUser({
        ...credentials,
        email_confirm: true,
        user_metadata: { tg_id: user.id, username: user.username ?? null },
      })
      if (error) {
        // При смене ключа восстанавливаем доступ только к связанному профилю.
        const { data: profile } = await admin.from('profiles').select('id')
          .eq('tg_id', user.id).maybeSingle()
        if (!profile) return json({ error: 'auth_failed' }, 500)
        const { data: account } = await admin.auth.admin.getUserById(profile.id)
        if (account.user?.email !== email) return json({ error: 'auth_failed' }, 500)
        const updated = await admin.auth.admin.updateUserById(profile.id, { password })
        if (updated.error) return json({ error: 'auth_failed' }, 500)
      }
      result = await login.auth.signInWithPassword(credentials)
    }
    const { data: session, error: sessionError } = result
    if (sessionError || !session.session || !session.user) {
      return json({ error: 'session_failed' }, 500)
    }
    const authUserId = session.user.id
    const { error: profileError } = await admin.from('profiles')
      .upsert({ id: authUserId, ...profileFields }, { onConflict: 'id' })
    if (profileError) return json({ error: 'profile_failed' }, 500)

    return json({
      access_token: session.session.access_token,
      refresh_token: session.session.refresh_token,
      expires_at: session.session.expires_at,
      user: {
        id: authUserId,
        tgId: user.id,
        firstName: user.first_name ?? null,
        username: user.username ?? null,
        photoUrl: user.photo_url ?? null,
      },
    })
  } catch {
    return json({ error: 'unexpected' }, 500)
  }
})

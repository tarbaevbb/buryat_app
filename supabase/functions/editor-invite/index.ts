import { invite } from './invite.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: cors })
  const reply = (status: string) => Response.json({ status }, { headers: cors })
  try {
    const { email, role } = await req.json()
    const authorization = req.headers.get('authorization')
    if (!authorization?.startsWith('Bearer ')) return reply('denied')
    return reply(
      await invite(email, role, authorization, {
        url: Deno.env.get('SUPABASE_URL')!,
        anonKey: Deno.env.get('SUPABASE_ANON_KEY')!,
        serviceKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      }),
    )
  } catch {
    return reply('failed')
  }
})

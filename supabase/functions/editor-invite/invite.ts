// The database authenticates the caller, including OTP and current admin role,
// before any privileged Auth request and again before granting access.
export async function invite(
  email: string,
  role: string,
  authorization: string,
  config: { url: string; anonKey: string; serviceKey: string },
  request: typeof fetch = fetch,
) {
  if (typeof email !== 'string' || !['admin', 'teacher'].includes(role)) return 'invalid'
  const address = email.trim().toLowerCase()
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || address.endsWith('@buryat.local') ||
    address.length > 254
  ) return 'invalid'
  async function grant() {
    const response = await request(config.url + '/rest/v1/rpc/editor_users', {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_action: 'grant', p_email: address, p_role: role }),
    })
    if (response.status === 401 || response.status === 403) return 'denied'
    const result = await response.json()
    if (!response.ok) return result?.message === 'already_editor' ? 'duplicate' : 'failed'
    return result === 'ok' || result === 'missing_account' ? result : 'failed'
  }
  const status = await grant()
  if (status !== 'missing_account') return status
  const sent = await request(config.url + '/auth/v1/invite', {
    method: 'POST',
    headers: {
      apikey: config.serviceKey,
      Authorization: 'Bearer ' + config.serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email: address }),
  })
  if (!sent.ok) return 'mail_error'
  return await grant() === 'ok' ? 'invited' : 'check_access'
}

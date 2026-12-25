import { expect, it, vi } from 'vitest'
import { invite } from './invite'
const config = { url: 'https://example.test', anonKey: 'public', serviceKey: 'private' }
it('does not invite on rejection or an existing account', async () => {
  for (const [reply, status] of [
    [Response.json({}, { status: 403 }), 'denied'],
    [Response.json('ok'), 'ok'],
  ] as const) {
    const send = vi.fn().mockResolvedValue(reply)
    expect(await invite('a@example.test', 'teacher', 'Bearer actor', config, send)).toBe(status)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][1].headers.Authorization).toBe('Bearer actor')
  }
})
it('only uses the service key to send the invitation and rechecks the caller', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json('missing_account'))
    .mockResolvedValueOnce(Response.json({}))
    .mockResolvedValueOnce(Response.json('ok'))
  expect(await invite('A@example.test', 'teacher', 'Bearer actor', config, send)).toBe('invited')
  expect(send.mock.calls.map(([, opts]) => opts.headers.Authorization)).toEqual([
    'Bearer actor',
    'Bearer private',
    'Bearer actor',
  ])
  expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({ email: 'a@example.test' })
})

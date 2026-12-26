import { test } from 'node:test'
import assert from 'node:assert/strict'
import { config, smoke } from './client.mjs'

const env = {
  SUPABASE_PROJECT_ID: 'demo',
  VITE_SUPABASE_URL: 'https://demo.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'sb_publishable_example',
  GITHUB_SHA: 'a'.repeat(40),
}
test('облачная сборка объясняет недостающие параметры и отклоняет неверный проект', () => {
  for (const name of Object.keys(env)) {
    assert.throws(() => config({ ...env, [name]: '' }), new RegExp(name))
  }
  assert.throws(() => config({ ...env, SUPABASE_PROJECT_ID: 'other' }), /SUPABASE_PROJECT_ID/)
  assert.throws(() => config({ ...env, VITE_SUPABASE_ANON_KEY: 'private' }), /VITE_SUPABASE_ANON_KEY/)
})
test('проверка публикации отклоняет старый HTML, отсутствие CSS и недоступный ресурс', async (t) => {
  const check = () => smoke('https://example.org/app/', config(env))
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('old'))
  await assert.rejects(check, /Другая версия/)
  const html = '<meta name="release" content="' + env.GITHUB_SHA + '"><script src="./index.js"></script>'
  fetch.mock.mockImplementation(async () => new Response(html))
  await assert.rejects(check, /CSS/)
  fetch.mock.mockImplementation(async (url) =>
    url.includes('?v=')
      ? new Response(html + '<link href="./theme.css">')
      : new Response(null, { status: 404 }),
  )
  await assert.rejects(check, /HTTP 404/)
})

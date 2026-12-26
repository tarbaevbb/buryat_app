import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

export function config(env) {
  const missing = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'SUPABASE_PROJECT_ID', 'GITHUB_SHA'].filter(
    (key) => !env[key]?.trim(),
  )
  if (missing.length) throw Error('Не заданы ' + missing.join(', '))
  const {
    VITE_SUPABASE_URL: url,
    VITE_SUPABASE_ANON_KEY: key,
    SUPABASE_PROJECT_ID: project,
    GITHUB_SHA: sha,
  } = env
  if (!/^[a-z0-9]+$/.test(project) || url !== 'https://' + project + '.supabase.co')
    throw Error('VITE_SUPABASE_URL не соответствует SUPABASE_PROJECT_ID')
  if (!/^sb_publishable_[\w-]+$/.test(key)) throw Error('Нужен публичный VITE_SUPABASE_ANON_KEY')
  if (!/^[a-f0-9]{40}$/.test(sha)) throw Error('Неверный GITHUB_SHA')
  return { url, key, sha }
}

const pages = ['index.html', 'admin/index.html']
async function build({ url, key, sha }) {
  const vite = await import('vite')
  await vite.build()
  const js = readdirSync('dist/assets')
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync('dist/assets/' + name, 'utf8'))
  for (const [name, value] of Object.entries({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: key })) {
    if (!js.some((chunk) => chunk.includes(value))) throw Error('В сборке отсутствует ' + name)
  }
  for (const page of pages) {
    const path = 'dist/' + page
    const html = readFileSync(path, 'utf8')
    if (!html.includes('</head>')) throw Error('Нет head в ' + page)
    writeFileSync(path, html.replace('</head>', '<meta name="release" content="' + sha + '"></head>'))
  }
  writeFileSync('dist/release.json', JSON.stringify({ sha, url }) + '\n')
}

async function get(url, headers) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(12000) })
  if (!r.ok) throw Error(url + ' HTTP ' + r.status)
  return r
}

export async function smoke(base, { url, key, sha }) {
  const root = new URL(base.endsWith('/') ? base : base + '/')
  const assets = new Set()
  for (const page of pages) {
    const address = new URL(page.replace(/index\.html$/, ''), root)
    const html = await (await get(address.href + '?v=' + sha)).text()
    if (!html.includes('<meta name="release" content="' + sha + '">')) throw Error('Другая версия ' + page)
    const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((m) => new URL(m[1], address).href)
      .filter((href) => href.startsWith(root.href))
    if (!refs.some((ref) => ref.endsWith('.js')) || !refs.some((ref) => ref.endsWith('.css')))
      throw Error('Нет JS или CSS в ' + page)
    refs.forEach((ref) => assets.add(ref))
  }
  await Promise.all(
    [...assets].map(async (href) => {
      const bytes = Buffer.from(await (await get(href)).arrayBuffer())
      if (!bytes.length || !bytes.equals(readFileSync('dist/' + href.slice(root.href.length))))
        throw Error('Не совпадает ресурс ' + href)
    }),
  )
  const auth = await (await get(url + '/auth/v1/settings', { apikey: key })).json()
  if (!auth.external?.email) throw Error('Supabase Auth недоступен для email')
  console.log('Pages, admin, ' + assets.size + ' ресурсов и Supabase Auth проверены для ' + sha)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const settings = config(process.env)
  const mode = process.argv[2]
  if (mode === 'build') await build(settings)
  else if (mode === 'smoke') {
    for (let i = 0; ; i++) {
      try {
        await smoke(process.argv[3], settings)
        break
      } catch (error) {
        if (i >= 9) throw error
        console.warn(error.message)
        await wait(10000)
      }
    }
  } else throw Error('Используйте build или smoke')
}

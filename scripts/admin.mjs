import { createServer } from 'vite'
import { mkdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { catalog, file, migration } from './sync-lessons.mjs'

const host = '127.0.0.1'
const port = 5174
const address = host + ':' + port
const revision = (raw) => createHash('sha256').update(raw).digest('hex')
function save(raw, data) {
  const next = JSON.stringify(data, null, 2) + '\n'
  const temp = file + '.tmp'
  writeFileSync(temp, next, { flag: 'wx' })
  let path
  try {
    if (catalog(JSON.parse(raw)) !== catalog(data)) path = migration(data)
    renameSync(temp, file)
    return { revision: revision(next), path }
  } catch (error) {
    if (path) rmSync(path)
    throw error
  } finally {
    rmSync(temp, { force: true })
  }
}
const server = await createServer({
  server: {
    host,
    port,
    strictPort: true,
    cors: false,
    watch: { ignored: ['**/public/voices/**', '**/src/data/content.json', '**/supabase/migrations/**'] },
  },
  plugins: [
    {
      name: 'local-course',
      configureServer(vite) {
        vite.middlewares.use('/api/voice', async (req, res) => {
          if (req.headers.host !== address || req.headers['x-editor'] !== '1' ||
              req.method !== 'PUT' || req.headers.origin !== 'http://' + address) {
            return res.writeHead(403).end()
          }
          try {
            const {voiceName, maxSeconds, rate} = await vite.ssrLoadModule('/src/lib/recording.ts')
            const name = req.url.slice(1)
            if (!voiceName.test(name) || !name.startsWith('local/') || req.headers['content-type'] !== 'audio/wav')
              return res.writeHead(400).end()
            let size = 0
            const chunks = []
            for await (const chunk of req) {
              size += chunk.length
              if (size > maxSeconds * rate * 2 + 44) return res.writeHead(413).end()
              chunks.push(chunk)
            }
            const audio = Buffer.concat(chunks)
            if (size < 44 + rate / 5 || audio.toString('ascii',0,4) !== 'RIFF' ||
                audio.toString('ascii',8,16) !== 'WAVEfmt ' || audio.readUInt16LE(20)!==1 ||
                audio.readUInt16LE(22)!==1 || audio.readUInt32LE(24)!==rate || audio.readUInt16LE(34)!==16 ||
                audio.toString('ascii',36,40) !== 'data' || audio.readUInt32LE(40) !== size-44)
              return res.writeHead(400).end()
            mkdirSync('public/voices/local', { recursive: true })
            writeFileSync('public/voices/' + name, audio, { flag: 'wx' })
            res.writeHead(201).end()
          } catch {
            res.writeHead(500).end()
          }
        })
        vite.middlewares.use('/api/course', async (req, res) => {
          const reply = (status, value) => {
            res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
            res.end(JSON.stringify(value))
          }
          if (req.headers.host !== address || req.headers['x-editor'] !== '1')
            return reply(403, { error: 'Нет доступа' })
          try {
            if (req.method === 'GET') {
              const raw = readFileSync(file, 'utf8')
              return reply(200, { revision: revision(raw), data: JSON.parse(raw) })
            }
            if (req.method !== 'PUT' || req.headers.origin !== 'http://' + address)
              return reply(403, { error: 'Нет доступа' })
            let body = ''
            req.setEncoding('utf8')
            for await (const part of req) {
              body += part
              if (body.length > 2000000) return reply(413, { error: 'Слишком большой курс' })
            }
            const { data, revision: base } = JSON.parse(body)
            const { validate } = await vite.ssrLoadModule('/src/admin/validate.ts')
            const raw = readFileSync(file, 'utf8')
            if (revision(raw) !== base)
              return reply(409, { error: 'Курс изменён на диске. Обновите страницу.' })
            const errors = validate(data, JSON.parse(raw))
            if (errors.length) return reply(400, { error: errors.join('\n') })
            return reply(200, save(raw, data))
          } catch (error) {
            reply(500, { error: error.message })
          }
        })
      },
    },
  ],
})
await server.listen()
console.log('Редактор курса http://' + address + '/admin.html')

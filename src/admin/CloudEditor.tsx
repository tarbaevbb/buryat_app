import { voiceBucket } from '../lib/recording'
import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BookOpenText } from 'lucide-react'
import { original, type Content } from '../data/course'
import { Editor, type Snapshot } from './Editor'
import { EditorReports } from './EditorReports'
import { EditorAnalytics } from './EditorAnalytics'
import { EditorUsers } from './EditorUsers'
import { editorSessionKey } from './editorClient'
import { validate } from './validate'

type Access = { initial: Snapshot; email: string; admin: boolean }

async function endSession(client: SupabaseClient) {
  try {
    await client.auth.signOut({ scope: 'local' })
  } finally {
    // Also forget credentials if the sign-out request failed offline.
    sessionStorage.removeItem(editorSessionKey)
  }
}

async function loadWorkspace(client: SupabaseClient, email: string): Promise<Access> {
  const { data, error } = await client.rpc('editor_workspace')
  if (error?.code === '42501' || (!error && !['teacher', 'admin'].includes(data?.role))) {
    await endSession(client)
    throw new Error('Нет доступа к редактору. Обратитесь к администратору.')
  }
  if (error) throw new Error('Не удалось загрузить редактор. Проверьте подключение и обновите страницу.')
  if (data.data && validate(data.data).length)
    throw new Error('Не удалось прочитать черновик. Обратитесь к администратору.')
  return {
    admin: data.role === 'admin',
    initial: { data: data.data ?? original, revision: data.revision ?? '' },
    email,
  }
}

export function CloudEditor({ client }: { client: SupabaseClient }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [restoring, setRestoring] = useState(true)
  const [access, setAccess] = useState<Access | null>(null)

  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])

  useEffect(() => {
    let active = true
    let signedOut = false
    const { data } = client.auth.onAuthStateChange((event) => {
      // Supabase also broadcasts other tabs' sign-outs.
      if (event === 'SIGNED_OUT' && !sessionStorage.getItem(editorSessionKey)) {
        signedOut = true
        setAccess(null)
        setRestoring(false)
        setSent(false)
        setCode('')
      }
    })
    async function restore() {
      try {
        const {
          data: { session },
        } = await client.auth.getSession()
        if (!active || !session?.user.email) return
        const workspace = await loadWorkspace(client, session.user.email)
        if (active && !signedOut) setAccess(workspace)
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Не удалось восстановить сессию.')
      } finally {
        if (active) setRestoring(false)
      }
    }
    void restore()
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  async function logout() {
    setAccess(null)
    setEmail('')
    setSent(false)
    setCode('')
    setError('')
    setBusy(true)
    try {
      await endSession(client)
    } finally {
      window.location.reload()
    }
  }

  async function saveDraft(data: Content, revision: string) {
    const result = await client.rpc('editor_workspace', { p_content: data, p_revision: revision || null })
    if (result.error?.message === 'draft_conflict')
      throw Error('Черновик уже изменён. Скачайте свои правки перед обновлением страницы.')
    if (result.error || !result.data?.revision)
      throw Error('Не удалось сохранить черновик. Проверьте подключение и права доступа.')
    return result.data.revision as string
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || (!sent && seconds)) return
    setError('')
    setBusy(true)
    const address = email.trim().toLowerCase()
    try {
      if (!sent) {
        const { error } = await client.auth.signInWithOtp({
          email: address,
          options: { shouldCreateUser: false },
        })
        if (error) {
          setError(
            error.status === 429
              ? 'Слишком много запросов. Попробуйте позже.'
              : 'Не удалось запросить код. Проверьте адрес и приглашение.',
          )
          return
        }
        setEmail(address)
        setSent(true)
        setSeconds(60)
        return
      }
      const verified = await client.auth.verifyOtp({ email: address, token: code, type: 'email' })
      setCode('')
      if (verified.error || !verified.data.session) {
        setError('Код неверный или истёк. Попробуйте ещё раз.')
        return
      }
      setAccess(await loadWorkspace(client, address))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось подключиться к редактору. Попробуйте ещё раз.')
    } finally {
      setBusy(false)
    }
  }

  if (restoring)
    return (
      <main className="editor-login">
        <p role="status">Проверяем доступ…</p>
      </main>
    )
  if (access)
    return (
      <Editor
        initial={access.initial}
        workspace={{
          uploadVoice: async (file, blob) => {
            const { error } = await client.storage.from(voiceBucket).upload(file, blob, {
              contentType: 'audio/wav', upsert: false,
            })
            if (error) throw Error('Не удалось загрузить запись. Проверьте подключение и доступ к хранилищу.')
          },
          reports: <EditorReports client={client} />,
          analytics: <EditorAnalytics client={client} />,
          users: access.admin ? <EditorUsers client={client} /> : null,
          email: access.email,
          roleLabel: access.admin ? 'Администратор' : 'Преподаватель',
          saveDraft,
          logout,
        }}
      />
    )
  return (
    <main className="editor-login">
      <form onSubmit={submit}>
        <div className="editor-brand">
          <BookOpenText aria-hidden="true" /> Буряад хэлэн
        </div>
        <h1>{sent ? 'Введите код' : 'Редактор курса'}</h1>
        <p>
          {sent
            ? 'Проверьте почту ' + email + '. Введите одноразовый код из письма.'
            : 'Вход для приглашённых редакторов. Пришлём одноразовый код на вашу почту.'}
        </p>
        {sent ? (
          <label>
            Код из письма
            <input
              key="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6,10}"
              maxLength={10}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
        ) : (
          <label>
            Электронная почта
            <input
              key="email"
              required
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button disabled={busy || (!sent && seconds > 0)} type="submit">
          {busy
            ? 'Подождите…'
            : sent
              ? 'Войти'
              : seconds
                ? 'Запросить код через ' + seconds + ' с'
                : 'Получить код'}
        </button>
        {sent && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setSent(false)
              setCode('')
              setError('')
            }}
          >
            Изменить почту или запросить новый код
          </button>
        )}
      </form>
    </main>
  )
}

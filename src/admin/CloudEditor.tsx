import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { BookOpenText } from 'lucide-react'
import { original, type Content } from '../data/course'
import { Editor, type Snapshot } from './Editor'
import { EditorUsers } from './EditorUsers'
import { validate } from './validate'

type Access = { initial: Snapshot; identity: string; admin: boolean }

export function CloudEditor({ client }: { client: SupabaseClient }) {
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [seconds, setSeconds] = useState(0)
  const [access, setAccess] = useState<Access | null>(null)

  useEffect(() => {
    if (!seconds) return
    const timer = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(timer)
  }, [seconds])

  useEffect(() => {
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') setAccess(null)
    })
    return () => data.subscription.unsubscribe()
  }, [client])

  async function logout() {
    setAccess(null)
    setEmail('')
    setSent(false)
    setCode('')
    setError('')
    setBusy(true)
    try {
      await client.auth.signOut({ scope: 'local' })
    } finally {
      // The editor session lives only in this page's memory.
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
      const { data, error } = await client.rpc('editor_workspace')
      if (error || !['teacher', 'admin'].includes(data?.role)) {
        setError(
          error?.code === '42501'
            ? 'Нет доступа к редактору. Обратитесь к администратору.'
            : 'Не удалось загрузить редактор. Проверьте подключение и настройки сервера.',
        )
        await client.auth.signOut({ scope: 'local' })
        return
      }
      if (data.data && validate(data.data).length) {
        setError('Не удалось прочитать черновик. Обратитесь к администратору.')
        await client.auth.signOut({ scope: 'local' })
        return
      }
      setAccess({
        admin: data.role === 'admin',
        initial: { data: data.data ?? original, revision: data.revision ?? '' },
        identity: address + ' · ' + (data.role === 'admin' ? 'Администратор' : 'Преподаватель'),
      })
    } catch {
      setError('Не удалось подключиться к редактору. Попробуйте ещё раз.')
    } finally {
      setBusy(false)
    }
  }

  if (access)
    return (
      <Editor
        initial={access.initial}
        workspace={{
          users: access.admin ? <EditorUsers client={client} /> : null,
          identity: access.identity,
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

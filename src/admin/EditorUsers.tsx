import { useState, useEffect, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

const roles = { teacher: 'Преподаватель', admin: 'Администратор' }
type Role = keyof typeof roles
type Member = { email: string; role: Role; self: boolean }

const errors: Record<string, string> = {
  denied: 'Требуется доступ администратора. Войдите снова.',
  duplicate: 'У этого адреса уже есть доступ.',
  invalid: 'Укажите действительный адрес почты.',
  mail_error: 'Не удалось отправить приглашение. Проверьте адрес и настройки почты.',
  check_access: 'Письмо отправлено, но выдачу доступа подтвердить не удалось. Обновите список.',
  role_conflict: 'Права уже изменились. Обновите список.',
  failed: 'Не удалось подтвердить изменения. Обновите список и проверьте подключение.',
}

export function EditorUsers({ client }: { client: SupabaseClient }) {
  const [members, setMembers] = useState<Member[] | null>(null)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<Role>('teacher')
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [version, refresh] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = await client.rpc('editor_users')
        if (!active) return
        if (result.error || !Array.isArray(result.data)) {
          setMembers(null)
          setError(result.error?.code === '42501' ? errors.denied : 'Не удалось загрузить пользователей.')
        } else setMembers(result.data)
      } catch {
        if (active) {
          setMembers(null)
          setError('Не удалось загрузить пользователей.')
        }
      } finally {
        if (active) setBusy(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [client, version])

  function reload(text = '') {
    setError('')
    setMessage(text)
    setBusy(true)
    refresh((v) => v + 1)
  }
  async function update(action: () => Promise<string>) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      reload(await action())
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'failed'
      if (reason === 'denied') setMembers(null)
      setError(errors[reason] ?? errors.failed)
      setBusy(false)
    }
  }
  function invite(event: FormEvent) {
    event.preventDefault()
    const address = email.trim().toLowerCase()
    if (
      !confirm(
        'Предоставить доступ ' +
          address +
          ' с ролью «' +
          roles[role] +
          '»? Новому пользователю придёт письмо.',
      )
    )
      return
    void update(async () => {
      const { data, error } = await client.functions.invoke('editor-invite', {
        body: { email: address, role },
      })
      if (error || !data) throw Error('failed')
      if (!['ok', 'invited'].includes(data.status)) throw Error(data.status)
      setEmail('')
      setRole('teacher')
      return data.status === 'invited'
        ? 'Приглашение отправлено на ' + address + '.'
        : 'Доступ выдан. Отправьте пользователю ссылку на редактор. Повторное письмо не отправлялось.'
    })
  }
  function change(member: Member, next?: Role) {
    const prompt = next
      ? 'Назначить ' + member.email + ' роль «' + roles[next] + '»?'
      : 'Отозвать доступ у ' + member.email + '? Личный черновик сохранится.'
    if (!confirm(prompt)) return
    void update(async () => {
      const { error } = await client.rpc('editor_users', {
        p_action: next ? 'role' : 'revoke',
        p_email: member.email,
        p_role: next ?? null,
        p_expected: member.role,
      })
      if (error) throw Error(error.code === '42501' ? 'denied' : error.message)
      return next
        ? 'Роль изменена. Чтобы увидеть новое меню, пользователю нужно обновить страницу.'
        : 'Доступ отозван.'
    })
  }
  return (
    <section className="editor-users">
      <div className="line">
        <h2>Пользователи</h2>
        <button disabled={busy} onClick={() => reload()}>
          Обновить
        </button>
      </div>
      <p>Преподаватель работает со своим черновиком. Администратор также управляет доступом к редактору.</p>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {busy && <p>Подождите…</p>}
      {members && (
        <fieldset disabled={busy}>
          <form className="line" onSubmit={invite}>
            <label className="field">
              Электронная почта
              <input
                required
                type="email"
                maxLength={254}
                placeholder="teacher@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label className="field">
              Роль
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="teacher">Преподаватель</option>
                <option value="admin">Администратор</option>
              </select>
            </label>
            <button className="primary">Пригласить</button>
          </form>
          <h3>Доступ к редактору · {members.length}</h3>
          <ul>
            {members.map((member) => (
              <li className="line entry" key={member.email}>
                <div>
                  <strong>{member.email}</strong>
                  {member.self && <span>Вы</span>}
                  <small>{roles[member.role]}</small>
                </div>
                {!member.self && (
                  <>
                    <button onClick={() => change(member, member.role === 'teacher' ? 'admin' : 'teacher')}>
                      {member.role === 'teacher' ? 'Назначить администратором' : 'Назначить преподавателем'}
                    </button>
                    <button className="revoke" onClick={() => change(member)}>
                      Отозвать доступ
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </fieldset>
      )}
    </section>
  )
}

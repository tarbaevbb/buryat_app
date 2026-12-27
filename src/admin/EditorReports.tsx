import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { courseVersion, getLesson } from '../data/course'

interface Report {
  id: string
  lesson: string
  task: string
  version: string
  comment: string
  sent: string
}

export function EditorReports({ client }: { client: SupabaseClient }) {
  const [resolved, archive] = useState(false)
  const [rows, show] = useState<Report[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [request, refresh] = useState<{ toggle?: string }>({})
  useEffect(() => {
    let active = true
    setBusy(true)
    setError('')
    async function load() {
      try {
        const { data, error } = await client.rpc('editor_reports', {
          p_resolved: resolved,
          p_toggle: request.toggle ?? null,
        })
        if (error || !Array.isArray(data)) throw Error()
        if (active) show(data)
      } catch {
        if (active) setError('Не удалось загрузить сообщения. Проверьте доступ и обновите список.')
      } finally {
        if (active) setBusy(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [client, resolved, request])
  return (
    <section>
      <h2>Сообщения учеников</h2>
      <p>Текущая версия курса · {courseVersion}</p>
      <div className="line">
        {['Открытые', 'Проверенные'].map((title, i) => (
          <button
            key={title}
            className={resolved === !!i ? 'active' : ''}
            disabled={busy}
            onClick={() => {
              archive(!!i)
              refresh({})
            }}
          >
            {title}
          </button>
        ))}
        <button disabled={busy} onClick={() => refresh({})}>
          Обновить
        </button>
      </div>
      {busy ? (
        <p>Загрузка…</p>
      ) : error ? (
        <p role="alert">{error}</p>
      ) : !rows.length ? (
        <p>Нет сообщений</p>
      ) : (
        rows.map((row) => (
          <article className="entry wrap-anywhere" key={row.id}>
            <h3 className="font-bold">
              {getLesson(row.lesson)?.title} · {row.lesson} · курс {row.version}
              {row.version !== courseVersion && <span className="ml-2 rounded bg-amber-50 p-1">Другая версия</span>}
            </h3>
            <small>{new Date(row.sent).toLocaleString('ru')}</small>
            <p>{row.task}</p>
            <p className="my-3 whitespace-pre-wrap rounded-lg bg-slate-50 p-3">{row.comment}</p>
            <button onClick={() => refresh({ toggle: row.id })}>
              {resolved ? 'Вернуть в открытые' : 'Проверено'}
            </button>
          </article>
        ))
      )}
    </section>
  )
}

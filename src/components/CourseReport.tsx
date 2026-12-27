import { useState } from 'react'
import { Flag } from 'lucide-react'
import { courseVersion } from '../data/course'
import { account } from '../lib/accountStorage'
import { isCloudEnabled, supabase } from '../lib/supabase'

export function CourseReport({ lesson, task }: { lesson: string; task: string }) {
  const [open, show] = useState(false)
  const [id] = useState(() => crypto.randomUUID())
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const online = isCloudEnabled && !!account.owner
  const text = ['Курс ' + courseVersion, lesson, task, comment.trim()].join('\n')

  async function send() {
    setBusy(true)
    setError('')
    try {
      if (online && supabase) {
        const result = await supabase.rpc('report_course_error', {
          p_id: id,
          p_lesson: lesson,
          p_version: courseVersion,
          p_task: task.slice(0, 1500),
          p_comment: comment.trim(),
        })
        if (result.error) {
          if (result.error.message === 'report_limit') {
            setError('Лимит на сегодня исчерпан. Повторите завтра.')
            return
          }
          throw result.error
        }
      } else await navigator.clipboard.writeText(text)
      setSent(true)
    } catch {
      setError(
        online
          ? 'Не удалось отправить. Проверьте подключение и попробуйте снова.'
          : 'Скопируйте текст вручную.',
      )
    } finally {
      setBusy(false)
    }
  }

  if (sent)
    return (
      <p className="mt-4 text-sm text-tg-hint" role="status">
        {online
          ? 'Спасибо! Сообщение отправлено редактору.'
          : 'Скопировано. Передайте сообщение преподавателю.'}
      </p>
    )
  return (
    <div className="mt-3 text-sm">
      <button
        type="button"
        className="flex min-h-11 items-center gap-2 font-semibold text-tg-hint"
        aria-expanded={open}
        onClick={() => show(!open)}
      >
        <Flag size={15} />
        Сообщить об ошибке
      </button>
      {open && (
        <form
          className="grid gap-3 rounded-2xl bg-tg-secondary-bg p-4"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <label className="font-bold">
            Что нужно исправить?
            <textarea
              className="mt-2 w-full rounded-xl bg-tg-bg p-3 font-normal"
              rows={3}
              value={comment}
              disabled={busy}
              maxLength={1000}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Например, нет подходящего варианта"
            />
          </label>
          <p>К сообщению приложим номер урока, задание и версию курса. Не указывайте личные данные.</p>
          {!online && <p>Без входа через Telegram можно скопировать сообщение для преподавателя.</p>}
          {error && <p role="alert">{error}</p>}
          {error && !online && <textarea aria-label="Текст сообщения" readOnly value={text} />}
          <div className="flex gap-4">
            <button
              className="min-h-11 font-bold text-tg-link disabled:opacity-50"
              disabled={!comment.trim() || busy}
            >
              {online ? 'Отправить' : 'Скопировать'}
            </button>
            <button type="button" disabled={busy} onClick={() => show(false)}>
              Отмена
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

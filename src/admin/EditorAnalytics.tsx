import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getLesson, getSentence, getUnit, getVocab } from '../data/course'

interface Report {
  learners: number
  completed: number
  accuracy: number | null
  eligible: number
  returned: number
  lessons: {
    lesson: string
    attempts: number
    completed: number
    stopped: number
    answered: number
    missed: number
    step: number | null
    stepStops: number | null
  }[]
  tasks: { lesson: string; task: string; answered: number; missed: number }[]
}

// Interpret IDs against the published course, never against an unpublished draft.
function lessonName(id: string) {
  const lesson = getLesson(id)
  if (!lesson) return id
  const unit = getUnit(lesson.unitId)
  return unit ? [unit.index + 1, lesson.index + 1].join('.') + ' · ' + lesson.title : lesson.title
}

function taskName(id: string, lesson: string) {
  const [kind, key, scene] = id.split(':')
  if (kind === 'match') return 'Сопоставление пар'
  if (key === 'scene') return 'Диалог · ' + (getLesson(lesson)?.scenes?.[Number(scene)]?.prompt ?? id)
  if (kind === 'build') {
    const sentence = getSentence(key)
    return (sentence?.gapWord ? 'Ввод слова · ' : 'Сборка · ') + (sentence?.ru ?? id)
  }
  if (kind === 'sentence-select') return 'Перевод фразы · ' + (getSentence(key)?.bxr ?? id)
  if (kind === 'reverse') return 'На бурятский · ' + (getVocab(key)?.ru ?? id)
  return 'На русский · ' + (getVocab(key)?.bxr ?? id)
}

function percent(value: number | null) {
  return value === null ? '—' : Math.round(value) + '%'
}

function Metric({ title, value, note }: { title: string; value: string | number; note: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-4">
      <div className="font-semibold">{title}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums text-teal-800">{value}</div>
      <p>{note}</p>
    </div>
  )
}

export function EditorAnalytics({ client }: { client: SupabaseClient }) {
  const [days, setDays] = useState(7)
  const [refresh, setRefresh] = useState(0)
  const [data, setData] = useState<Report | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function load() {
      setError('')
      setData(null)
      try {
        const result = await client.rpc('editor_analytics', { p_days: days })
        if (!active) return
        if (result.error?.code === '42501') {
          setError('Нет доступа к аналитике. Войдите в редактор снова.')
          return
        }
        if (result.error || !result.data) throw Error()
        setData(result.data)
      } catch {
        if (active) setError('Не удалось загрузить отчёт. Проверьте соединение и нажмите «Обновить».')
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [client, days, refresh])

  return (
    <div>
      <section>
        <div className="line">
          <div>
            <h2>Аналитика курса</h2>
          </div>
          {[7, 30].map((period) => (
            <button
              key={period}
              aria-pressed={days === period}
              className={days === period ? 'active' : ''}
              onClick={() => setDays(period)}
            >
              {period} дней
            </button>
          ))}
          <button onClick={() => setRefresh((n) => n + 1)}>Обновить</button>
        </div>
        <p>
          Опубликованный курс · включая сегодня по времени Улан-Удэ. Данные поступают после синхронизации.
        </p>
        {error ? (
          <p role="alert">{error}</p>
        ) : !data ? (
          <p role="status">Загружаем отчёт…</p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Metric
              title="Активные ученики"
              value={data.learners}
              note="Открыли урок или закончили повторение"
            />
            <Metric title="Пройдено уроков" value={data.completed} note="Включая повторные прохождения" />
            <Metric
              title="Точность"
              value={percent(data.accuracy)}
              note="С первой попытки среди решённых заданий"
            />
            <Metric
              title="Вернулись на второй день"
              value={percent(data.eligible ? (100 * data.returned) / data.eligible : null)}
              note={
                data.eligible
                  ? [data.returned, 'из', data.eligible, 'новых учеников'].join(' ')
                  : 'Пока нет полных данных'
              }
            />
          </div>
        )}
        {data && (
          <p>
            Возврат считаем с первого занятия в журнале, когда ученик ответил на задание или завершил
            тренировку. В расчёт входят ученики, у которых второй день уже закончился.
          </p>
        )}
      </section>
      {data && (
        <>
          <section>
            <h2>Ошибки и остановки по урокам</h2>
            <p>
              В разбивке только версии с аналитикой заданий. Здесь учитываются и ошибки в незавершённых
              заданиях. Остановкой считаем паузу от 24 часов до возобновления урока.
            </p>
            {!data.lessons.length && <p>После первых занятий здесь появится разбивка по урокам.</p>}
            {data.lessons.map((l) => (
              <article key={l.lesson} className="entry">
                <strong>{lessonName(l.lesson)}</strong>
                <div className="mt-1 tabular-nums">
                  {l.answered
                    ? `С ошибкой · ${l.missed} из ${l.answered} заданий (${percent((100 * l.missed) / l.answered)})`
                    : 'Ответов пока нет'}
                </div>
                <div className="mt-2 flex h-2 overflow-hidden rounded bg-slate-200" aria-hidden="true">
                  <div className="bg-teal-600" style={{ width: percent((100 * l.completed) / l.attempts) }} />
                  <div className="bg-amber-500" style={{ width: percent((100 * l.stopped) / l.attempts) }} />
                </div>
                <p className="flex flex-wrap gap-x-4 tabular-nums">
                  <span className="text-teal-800">Завершено · {l.completed}</span>
                  <span className="text-amber-800">Прервано · {l.stopped}</span>
                  <span>В процессе · {l.attempts - l.completed - l.stopped}</span>
                </p>
                {l.step && (
                  <div>
                    Чаще всего останавливаются на задании №{l.step} · {l.stepStops} из {l.stopped}
                  </div>
                )}
              </article>
            ))}
          </section>
          <section>
            <h2>Задания с ошибками</h2>
            <p>
              До 12 заданий с наибольшим числом ошибок. Несколько неверных ответов на одном шаге считаются
              одной ошибкой.
            </p>
            {!data.tasks.length && <p>Ошибки за этот период пока не зафиксированы.</p>}
            {data.tasks.map((t) => (
              <article
                className="entry flex flex-wrap items-center justify-between gap-2"
                key={t.lesson + '/' + t.task}
              >
                <div className="min-w-0 wrap-anywhere">
                  <strong>{taskName(t.task, t.lesson)}</strong>
                  <p>{lessonName(t.lesson)}</p>
                </div>
                <div className="tabular-nums">
                  <strong>
                    С ошибкой · {t.missed} из {t.answered}
                  </strong>
                  <p>{percent((100 * t.missed) / t.answered)} ответов</p>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  )
}

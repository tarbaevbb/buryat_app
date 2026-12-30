import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ExampleTable } from '../components/ExampleTable'
import { PracticeHeader } from '../components/Practice'
import type { GrammarLesson } from '../data/types'
import { grammar, topics } from '../features/grammar/catalog'
import { PracticeSession } from '../features/practice/PracticeSession'
import { readPractice } from '../features/practice/progress'
import { useBackButton } from '../telegram/hooks'

export function GrammarScreen({ overlay = false }: { overlay?: boolean }) {
  const { ruleId } = useParams()
  const navigate = useNavigate()
  const { state } = useLocation()
  const rule = grammar.find((item) => item.id === ruleId)
  const back = useCallback(() => {
    if (overlay) navigate(-1)
    else if (ruleId)
      navigate('/grammar', { replace: true, state: { active: ruleId, query: state?.query } })
    else navigate('/', { replace: true })
  }, [navigate, overlay, ruleId, state?.query])
  useBackButton(true, back)
  if (ruleId && !rule) return <Navigate to="/grammar" replace />
  const screen = (
    <main className="pt-safe pb-safe mx-auto max-w-lg px-4 [overflow-wrap:anywhere]">
      <div className="sticky top-0 z-10 bg-tg-bg">
        <PracticeHeader title={rule?.title ?? 'Грамматика'} back={back} />
      </div>
      {rule ? (
        <PracticeSession
          key={rule.id}
          item={rule}
          backToList={
            <button onClick={back} className="min-h-11 font-bold">
              {overlay ? 'Вернуться к карточке' : 'Все темы грамматики'}
            </button>
          }
        >
          <Rule lesson={rule} />
        </PracticeSession>
      ) : (
        <Catalog />
      )}
    </main>
  )
  return overlay ? <RuleDialog close={back}>{screen}</RuleDialog> : screen
}

// Сохраняем под окном весь урок, включая набранный текст, плитки и позицию прокрутки.
function RuleDialog({ close, children }: { close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    if (dialog.showModal) dialog.showModal()
    else dialog.open = true
    const root = document.documentElement
    const previous = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = previous
      dialog.close?.()
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label="Правило грамматики"
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto overscroll-contain bg-tg-bg p-0 text-tg-text"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      {children}
    </dialog>
  )
}

function Rule({ lesson }: { lesson: GrammarLesson }) {
  return (
    <article className="grid gap-6">
      <div className="rounded-2xl bg-teal-500/10 p-4">
        <p className="text-xs font-bold uppercase tracking-wide opacity-75">
          {lesson.topic ?? 'Правило'} · Заданий {lesson.tasks.length}
        </p>
        <p className="mt-1 font-semibold">{lesson.goal}</p>
      </div>
      {lesson.sections.map((section, i) => (
        <section key={i} className="grid gap-3">
          <h2 className="text-lg font-black leading-tight">{section.title}</h2>
          <p className="whitespace-pre-line leading-relaxed">{section.text}</p>
          <ExampleTable grammar rows={section.examples} />
        </section>
      ))}
    </article>
  )
}

function Catalog() {
  const { state } = useLocation()
  const [search, setSearch] = useState<string>(state?.query ?? '')
  const query = search.trim().toLowerCase()
  const [records] = useState(() => new Map(grammar.map((item) => [item.id, readPractice(item)])))
  const finished = grammar.filter((item) => records.get(item.id)?.best !== null).length
  const rows = topics
    .map((lessons, index) => {
      const title = lessons[0].topic || lessons[0].title
      const visible = lessons.filter(
        (lesson) =>
          !query ||
          [
            title,
            lesson.title,
            lesson.goal,
            ...lesson.sections.flatMap((s) => [
              s.title,
              s.text,
              ...s.examples.flatMap((e) => [e.bxr, e.ru]),
            ]),
          ].some((text) => text.toLowerCase().includes(query)),
      )
      return { title, visible, index, grouped: !!lessons[0].topic }
    })
    .filter(({ visible }) => visible.length)

  useLayoutEffect(() => {
    if (state?.active)
      document.getElementById('rule-' + state.active)?.scrollIntoView?.({ block: 'center' })
    else document.scrollingElement?.scrollTo?.(0, 0)
  }, [state?.active])

  function lessonRow(lesson: GrammarLesson, number?: number) {
    const { marks, best } = records.get(lesson.id)!
    const done = marks.filter(Boolean).length
    return (
      <Link
        key={lesson.id}
        id={'rule-' + lesson.id}
        to={'/grammar/' + lesson.id}
        state={{ query: search }}
        className="flex min-h-16 items-center gap-3 px-3 py-3 text-left hover:bg-teal-500/5"
      >
        {number && <NumberBadge number={number} />}
        <span className="min-w-0 flex-1">
          <span className="block font-bold leading-snug">{lesson.title}</span>
          <span className="mt-1 block text-xs opacity-75">
            {done && done < marks.length
              ? 'Выполнено ' + done + ' из ' + marks.length
              : best !== null
                ? 'Лучший результат · ' + best + ' из ' + marks.length
                : lesson.goal}
          </span>
        </span>
        {best === marks.length ? (
          <Check aria-label="Всё верно" className="shrink-0 text-teal-500" size={20} />
        ) : (
          <ChevronRight aria-hidden size={18} className="shrink-0 opacity-60" />
        )}
      </Link>
    )
  }
  return (
    <div className="grid gap-3 pb-8">
      <div className="rounded-2xl bg-teal-500/10 p-4">
        <div className="flex justify-between gap-2 font-bold">
          <p>Тем · {topics.length}</p>
          <p>
            Уроков · {finished} из {grammar.length}
          </p>
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-tg-bg">
          <div
            className="h-full bg-teal-600"
            style={{ width: (100 * finished) / (grammar.length || 1) + '%' }}
          />
        </div>
        <p className="mt-3 text-sm">
          Начните с любой темы. Результаты хранятся на этом устройстве. Сердца и XP не меняются.
        </p>
      </div>
      <div className="flex items-center gap-2 rounded-xl bg-tg-secondary-bg px-3">
        <Search size={18} aria-hidden />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Найти правило"
          placeholder="Найти правило или пример"
          className="min-h-12 min-w-0 flex-1 bg-transparent"
        />
        {search && (
          <button
            className="grid size-11 place-items-center"
            aria-label="Очистить поиск"
            onClick={() => setSearch('')}
          >
            <X size={18} />
          </button>
        )}
      </div>
      {!rows.length && <p className="p-4 text-center">Темы не найдены. Попробуйте другое слово.</p>}
      {rows.map(({ title, visible, index, grouped }) => (
        <div key={index} className="overflow-hidden rounded-2xl border-2 border-tg-secondary-bg">
          {grouped ? (
            <details
              open={!!query || visible.some((item) => item.id === state?.active)}
              className="group"
            >
              <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 p-3 font-bold">
                <NumberBadge number={index + 1} />
                <span className="flex-1">{title}</span>
                <span className="text-xs opacity-70">Уроков · {visible.length}</span>
                <ChevronDown aria-hidden size={18} className="group-open:rotate-180" />
              </summary>
              <div className="divide-y divide-tg-secondary-bg border-t border-tg-secondary-bg pl-3">
                {visible.map((item) => lessonRow(item))}
              </div>
            </details>
          ) : (
            lessonRow(visible[0], index + 1)
          )}
        </div>
      ))}
    </div>
  )
}

function NumberBadge({ number }: { number: number }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-teal-500/10 font-black tabular-nums">
      {number}
    </span>
  )
}

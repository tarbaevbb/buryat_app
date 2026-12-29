import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, Languages, MessagesSquare } from 'lucide-react'
import { Button, OptionCard } from '../components/Button'
import { BuryatInput, PracticeHeader } from '../components/Practice'
import { course, original } from '../data/course'
import type { Workshop, WorkshopTask } from '../data/types'
import {
  isAccepted,
  readWorkshop,
  saveWorkshop,
  score,
  type Mark,
} from '../features/workshops/progress'
import { useBackButton } from '../telegram/hooks'
import { normalize } from '../lib/normalize'
import { makeRng, shuffle } from '../lib/rng'

const catalog = '/language-practice/workshops'
const workshops = original.workshops ?? []
const action = 'min-h-12 rounded-2xl bg-teal-700 px-4 py-3 font-bold text-white disabled:opacity-50'

export function WorkshopScreen() {
  const { unitId } = useParams()
  const navigate = useNavigate()
  const fromMap = useLocation().state?.fromMap
  const back = useCallback(() => {
    navigate(fromMap ? '/' : unitId ? catalog : '/language-practice', { replace: true })
  }, [fromMap, navigate, unitId])
  useBackButton(true, back)
  const item = workshops.find((w) => w.unitId === unitId)
  if (unitId && !item) return <Navigate to={catalog} replace />
  return (
    <main className="pt-safe pb-safe mx-auto max-w-lg px-4 break-words">
      <PracticeHeader title={item?.title ?? 'Тематические практикумы'} back={back} />
      {item ? <Session key={unitId} workshop={item} /> : <Catalog />}
    </main>
  )
}

function Catalog() {
  return (
    <div className="grid gap-3 pb-8">
      <p className="mb-1 text-sm">
        Выберите любую тему. Результаты сохраняются на этом устройстве. Сердца и XP не меняются.
      </p>
      {course.units.map((unit) => {
        const item = workshops.find((w) => w.unitId === unit.id)
        if (!item) return null
        const { marks, best } = readWorkshop(item)
        const done = marks.filter(Boolean).length
        return (
          <Link
            key={unit.id}
            to={catalog + '/' + unit.id}
            className="flex items-center gap-3 rounded-2xl border-2 border-tg-secondary-bg p-4"
          >
            <span aria-hidden className="text-2xl">
              {unit.emoji}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold opacity-70">
                Раздел {unit.index + 1} ·{' '}
                {done ? 'Выполнено ' + done + ' из ' + marks.length : 'Заданий ' + marks.length}
              </p>
              <h2 className="my-1 text-lg font-black">{item.title}</h2>
              <p className="text-sm">{item.goal}</p>
              {best !== null && (
                <p className="mt-2 text-sm font-bold">
                  Лучший результат · {best} из {marks.length}
                </p>
              )}
            </div>
            <ChevronRight size={18} aria-hidden />
          </Link>
        )
      })}
    </div>
  )
}

function Material({ workshop }: { workshop: Workshop }) {
  const [translate, setTranslate] = useState(false)
  return (
    <div className="grid gap-4">
      <p className="font-bold">{workshop.goal}</p>
      <p>{workshop.theory}</p>
      <table className="w-full table-fixed overflow-hidden rounded-2xl bg-tg-secondary-bg text-sm">
        <thead>
          <tr className="bg-teal-500/10 text-left">
            <th className="p-3">По-бурятски</th>
            <th className="p-3">По-русски</th>
          </tr>
        </thead>
        <tbody>
          {workshop.examples.map((line, i) => (
            <tr className="border-t border-tg-bg" key={i}>
              <td lang="bxr" className="p-3 font-bold">
                {line.bxr}
              </td>
              <td className="p-3">{line.ru}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-black">
          <MessagesSquare size={19} aria-hidden />
          Диалог
        </h2>
        <button
          className="flex min-h-11 items-center gap-1 text-sm font-bold"
          aria-pressed={translate}
          onClick={() => setTranslate(!translate)}
        >
          <Languages size={17} aria-hidden />
          {translate ? 'Скрыть перевод' : 'Показать перевод'}
        </button>
      </div>
      <div className="grid gap-2">
        {workshop.dialogue.map((line, i) => (
          <div
            key={i}
            className={
              'max-w-[90%] rounded-2xl px-4 py-2 ' +
              (i % 2
                ? 'justify-self-end rounded-br-sm bg-teal-500/15'
                : 'justify-self-start rounded-bl-sm bg-tg-secondary-bg')
            }
          >
            <p lang="bxr" className="font-semibold">
              {line.bxr}
            </p>
            {translate && <p className="mt-1 text-sm opacity-80">{line.ru}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

function Session({ workshop }: { workshop: Workshop }) {
  const [progress, setProgress] = useState(() => readWorkshop(workshop))
  const [index, setIndex] = useState<number | null>(null)
  const { marks, best } = progress
  const pending = marks.indexOf(null)
  const count = score(marks)
  const total = marks.length
  const task = index === null ? undefined : workshop.tasks[index]
  useEffect(() => {
    document.scrollingElement?.scrollTo?.(0, 0)
  }, [index])

  function update(next: typeof marks) {
    const value = {
      marks: next,
      best: next.includes(null) ? best : Math.max(best ?? 0, score(next)),
    }
    setProgress(value)
    saveWorkshop(workshop, value)
  }

  function restart(mistakesOnly: boolean) {
    const next = marks.map((mark) => (mistakesOnly && mark === 'correct' ? mark : null))
    update(next)
    setIndex(next.indexOf(null))
  }

  if (index === null)
    return (
      <>
        <Material workshop={workshop} />
        <div className="sticky bottom-0 mt-4 bg-tg-bg pb-safe">
          <button className={action + ' my-3 w-full'} onClick={() => setIndex(pending)}>
            {pending === -1
              ? 'Посмотреть результат'
              : marks.some(Boolean)
                ? 'Продолжить'
                : 'Начать практикум'}
          </button>
        </div>
      </>
    )

  if (!task)
    return (
      <div className="grid gap-4 pb-8">
        <div className="rounded-2xl bg-teal-500/10 p-5 text-center">
          <h2 className="text-xl font-black">
            Выполнено верно · {count} из {total}
          </h2>
          <p className="mt-2 text-sm">
            Включая самопроверку. Задания с подсказкой можно пройти ещё раз.
          </p>
        </div>
        {count < total && (
          <button className={action} onClick={() => restart(true)}>
            Повторить сложные задания · {total - count}
          </button>
        )}
        <Button variant="plain" onClick={() => restart(false)}>
          Пройти заново
        </Button>
        <Link className="py-2 text-center font-bold" to={catalog} replace>
          Все практикумы
        </Link>
        <h2 className="font-black">Разбор ответов</h2>
        {workshop.tasks.map((t, i) => (
          <details key={i} className="rounded-2xl bg-tg-secondary-bg p-4">
            <summary className="cursor-pointer text-sm font-bold">
              {i + 1}.{' '}
              {marks[i] === 'correct'
                ? 'Верно'
                : marks[i] === 'shown'
                  ? 'С подсказкой'
                  : 'Повторить'}{' '}
              · {t.prompt}
            </summary>
            <Solution task={t} />
          </details>
        ))}
      </div>
    )

  return (
    <div className="grid gap-4 pb-8">
      <div className="flex items-center justify-between text-sm font-bold">
        <span>
          Задание {index + 1} из {total}
        </span>
        <button className="min-h-11" onClick={() => setIndex(null)}>
          К диалогу
        </button>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-tg-secondary-bg">
        <div
          className="h-full bg-teal-600"
          style={{ width: (marks.filter(Boolean).length * 100) / total + '%' }}
        />
      </div>
      <Task
        key={index}
        task={task}
        mark={marks[index]}
        record={(mark) => update(marks.map((old, i) => (i === index ? mark : old)))}
        advance={() => setIndex(pending)}
        last={pending === -1}
      />
    </div>
  )
}

function Solution({ task }: { task: WorkshopTask }) {
  return (
    <>
      <p className="mt-2 font-bold whitespace-pre-line">{task.answers.join(' / ')}</p>
      <p className="mt-2 text-sm">{task.explanation}</p>
    </>
  )
}

interface TaskProps {
  task: WorkshopTask
  mark: Mark | null
  record: (mark: Mark) => void
  advance: () => void
  last: boolean
}

function Task({ task, mark, record, advance, last }: TaskProps) {
  const [answer, setAnswer] = useState('')
  const [sample, setSample] = useState(false)
  const [options] = useState(() => shuffle(task.options ?? [], makeRng(Date.now())))
  const self = task.kind === 'self'
  const check = () => {
    if (!mark && normalize(answer)) record(isAccepted(task, answer) ? 'correct' : 'wrong')
  }
  return (
    <>
      <div className="rounded-2xl bg-tg-secondary-bg p-4">
        <p className="mb-2 text-sm opacity-70">
          {self
            ? 'Самопроверка · без записи голоса'
            : task.kind === 'input'
              ? 'Заполните пропуск'
              : 'Выберите подходящий ответ'}
        </p>
        <h2 className="text-lg font-bold whitespace-pre-line">{task.prompt}</h2>
      </div>
      {task.kind === 'choice' &&
        options.map((option) => (
          <OptionCard
            key={option}
            disabled={!!mark}
            onClick={() => setAnswer(option)}
            state={
              mark && isAccepted(task, option)
                ? 'correct'
                : answer === option
                  ? mark === 'wrong'
                    ? 'wrong'
                    : 'selected'
                  : 'idle'
            }
          >
            {option}
          </OptionCard>
        ))}
      {task.kind === 'input' && (
        <BuryatInput value={answer} onChange={setAnswer} onEnter={check} disabled={!!mark} />
      )}
      {mark || sample ? (
        <div role="status" className="rounded-2xl bg-tg-secondary-bg p-4">
          <p className="font-black">
            {self
              ? 'Пример ответа'
              : mark === 'correct'
                ? 'Верно!'
                : mark === 'shown'
                  ? 'Ответ для самопроверки'
                  : 'Правильный ответ'}
          </p>
          <Solution task={task} />
        </div>
      ) : self ? (
        <button className={action} onClick={() => setSample(true)}>
          Показать пример
        </button>
      ) : (
        <>
          <button className={action} disabled={!normalize(answer)} onClick={check}>
            Проверить
          </button>
          <button className="min-h-11 font-bold" onClick={() => record('shown')}>
            Показать ответ и отложить для повторения
          </button>
        </>
      )}
      {sample && !mark && (
        <>
          <button className={action} onClick={() => record('correct')}>
            Получилось
          </button>
          <Button variant="plain" onClick={() => record('wrong')}>
            Повторить позже
          </Button>
        </>
      )}
      {mark && (
        <button className={action} onClick={advance}>
          {last ? 'К результатам' : 'Дальше'}
        </button>
      )}
    </>
  )
}

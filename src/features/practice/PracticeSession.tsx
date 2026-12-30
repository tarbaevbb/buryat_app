import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, OptionCard } from '../../components/Button'
import { BuryatInput } from '../../components/Practice'
import type { WorkshopTask } from '../../data/types'
import {
  isAccepted,
  readPractice,
  savePractice,
  score,
  type Mark,
  type PracticeSet,
} from './progress'
import { normalize } from '../../lib/normalize'
import { makeRng, shuffle } from '../../lib/rng'

const action = 'min-h-12 rounded-2xl bg-teal-700 px-4 py-3 font-bold text-white disabled:opacity-50'

interface SessionProps {
  item: PracticeSet
  backToList: ReactNode
  children: ReactNode
}

export function PracticeSession({ item, backToList, children }: SessionProps) {
  const grammar = 'sections' in item
  const top = useRef<HTMLDivElement>(null)

  const [progress, setProgress] = useState(() => readPractice(item))
  const [index, setIndex] = useState<number | null>(null)
  const [reviewing, setReviewing] = useState(false)
  const { marks, best } = progress
  const pending = marks.indexOf(null)
  const count = score(marks)
  const total = marks.length
  const task = index === null ? undefined : item.tasks[index]
  useEffect(() => {
    const dialog = top.current?.closest('dialog')
    if (dialog) dialog.scrollTop = 0
    else document.scrollingElement?.scrollTo?.(0, 0)
  }, [index, reviewing])

  function update(next: typeof marks) {
    const value = {
      marks: next,
      best: next.includes(null) ? best : Math.max(best ?? 0, score(next)),
    }
    setProgress(value)
    savePractice(item, value)
  }

  function restart(mistakesOnly: boolean) {
    const next = marks.map((mark) => (mistakesOnly && mark === 'correct' ? mark : null))
    update(next)
    setIndex(next.indexOf(null))
  }

  const start = (
    <>
      {children}
      <div className="sticky bottom-0 mt-4 bg-tg-bg pb-safe">
        <button
          className={action + ' my-3 w-full'}
          onClick={() => (reviewing ? setReviewing(false) : setIndex(pending))}
        >
          {reviewing
            ? 'К заданию'
            : pending === -1
              ? 'Посмотреть результат'
              : marks.some(Boolean)
                ? 'Продолжить'
                : grammar
                  ? 'К упражнениям'
                  : 'Начать практикум'}
        </button>
      </div>
    </>
  )

  const result = (
    <div className="grid gap-4 pb-8">
      <div className="rounded-2xl bg-teal-500/10 p-5 text-center">
        <h2 className="text-xl font-black">
          Выполнено верно · {count} из {total}
        </h2>
        <p className="mt-2 text-sm">
          {item.tasks.some((t) => t.kind === 'self') && 'Включая самопроверку. '}
          {count < total
            ? 'Повторите ошибки и задания с подсказкой.'
            : 'Все задания выполнены без ошибок.'}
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
      {backToList}
      <h2 className="font-black">Разбор ответов</h2>
      {item.tasks.map((t, i) => (
        <details key={i} className="rounded-2xl bg-tg-secondary-bg p-4">
          <summary className="cursor-pointer text-sm font-bold">
            {i + 1}.{' '}
            {marks[i] === 'correct' ? 'Верно' : marks[i] === 'shown' ? 'С подсказкой' : 'Повторить'}{' '}
            · {t.prompt}
          </summary>
          <Solution task={t} />
        </details>
      ))}
    </div>
  )

  return (
    <div ref={top}>
      {(reviewing || index === null) && start}
      {index !== null &&
        (!task ? (
          result
        ) : (
          <div className={reviewing ? 'hidden' : 'grid gap-4 pb-8'}>
            <div className="flex items-center justify-between text-sm font-bold">
              <span>
                {grammar && index === total - 1 ? 'Итоговая проверка' : 'Задание'} {index + 1} из{' '}
                {total}
              </span>
              <button className="min-h-11" onClick={() => setReviewing(true)}>
                {grammar ? 'К правилу' : 'К диалогу'}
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
        ))}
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

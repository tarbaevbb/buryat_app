import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Target } from 'lucide-react'
import { useToday } from '../hooks/useToday'
import { useProgress } from '../store/progressStore'
import { flushProgress } from '../hooks/useCloudAuth'
import { course } from '../data/course'
import { Button } from './Button'

export function DailyGoal({ profile = false }: { profile?: boolean }) {
  const navigate = useNavigate()
  const today = useToday()
  const goal = useProgress((s) => s.dailyGoal)
  const lessons = useProgress((s) => s.lessons)
  const xp = useProgress((s) => s.dailyXp[today] ?? 0)
  const confirmed = useProgress((s) => s.goalProgress)
  const pending = useProgress((s) => s.pendingLessons.length + s.pendingReviews.length)
  const [editing, edit] = useState(false)
  const [choice, choose] = useState(goal ?? 20)
  const welcome = !profile && !goal && Object.keys(lessons).length === 0
  const current = confirmed && !pending && confirmed.until > Date.now() ? confirmed.xp : xp
  const done = !!goal && current >= goal
  return (
    <section className="mb-5 rounded-2xl border-2 border-brand/25 bg-brand/5 p-4">
      <div className="flex items-center gap-2 font-black">
        {done ? <CheckCircle2 className="text-brand" /> : <Target className="text-brand" />}
        <h2 className="flex-1">
          {welcome ? 'Мэндээ! Начнём знакомство' : done ? 'Цель дня достигнута' : 'Цель дня'}
        </h2>
        {goal && (
          <span>
            {current} / {goal} XP
          </span>
        )}
      </div>
      {goal && (
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-tg-secondary-bg">
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: Math.min(100, (current / goal) * 100) + '%' }}
          />
        </div>
      )}
      {welcome && (
        <p className="mt-2 text-sm">
          Начните с приветствия. Посмотрите карточку, выберите перевод и вспомните слово ещё раз. Один урок
          приносит от 11 до 20 XP.
        </p>
      )}
      {!goal || editing ? (
        <>
          <p className="mt-3 text-sm font-bold">Сколько XP хотите набрать за день?</p>
          <div className="my-3 grid grid-cols-3 gap-2">
            {[10, 20, 40].map((n) => (
              <button
                type="button"
                key={n}
                aria-pressed={choice === n}
                onClick={() => choose(n)}
                className={
                  'rounded-xl border-2 py-3 font-bold ' +
                  (choice === n ? 'border-brand bg-brand/10' : 'border-tg-secondary-bg bg-tg-bg')
                }
              >
                {n} XP
              </button>
            ))}
          </div>
          <Button
            className="mb-1 w-full"
            onClick={() => {
              useProgress.setState({ dailyGoal: choice, goalPending: true })
              edit(false)
              void flushProgress()
              if (welcome) navigate('/lesson/' + course.lessons[0].id)
            }}
          >
            {welcome ? 'Начать первый урок' : 'Сохранить цель'}
          </Button>
        </>
      ) : (
        profile && (
          <button
            className="mt-2 min-h-11 text-sm font-bold text-tg-link"
            onClick={() => {
              choose(goal)
              edit(true)
            }}
          >
            Изменить цель
          </button>
        )
      )}
      {profile && (
        <p className="mt-2 text-sm">
          Напоминания и часовой пояс можно настроить командой /settings в{' '}
          <a
            className="font-bold text-tg-link"
            href="https://t.me/buryat_learn_bot"
            target="_blank"
            rel="noreferrer"
          >
            Telegram-боте
          </a>
          .
        </p>
      )}
    </section>
  )
}

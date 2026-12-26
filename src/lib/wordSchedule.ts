import { addDays, dayKey } from './dates'
import type { WordStat } from './progress'

const intervals = [1, 1, 3, 7, 14, 30]

// Шаг 0 — ошибка. Исправление в тот же день не повышает ступень.
export function dueDay(stat: WordStat) {
  const schedule = stat.schedule
  return schedule ? dayKey(addDays(new Date(schedule.at), intervals[schedule.step])) : ''
}

export function isWeak(stat: Pick<WordStat, 'errors' | 'schedule'>) {
  return stat.schedule ? stat.schedule.step === 0 : stat.errors > 0
}

export function wordLevel(stat: WordStat) {
  if (isWeak(stat)) return 'Сложное'
  if ((stat.schedule?.step ?? 0) >= 4) return 'Освоено'
  return stat.seen > 1 ? 'Изучается' : 'Новое'
}

export function answerWord(prev: WordStat | undefined, correct: boolean, at = Date.now()): WordStat {
  const stat = prev ?? { errors: 0, seen: 0, lastErrorAt: 0 }
  let schedule = stat.schedule
  if (!correct) schedule = { at, step: 0 }
  else if (!schedule || dayKey(new Date(at)) >= dueDay(stat)) {
    schedule = { at, step: Math.min((schedule?.step ?? 0) + 1, intervals.length - 1) }
  }
  return {
    seen: stat.seen + 1,
    errors: stat.errors + Number(!correct),
    lastErrorAt: correct ? stat.lastErrorAt : at,
    schedule,
  }
}

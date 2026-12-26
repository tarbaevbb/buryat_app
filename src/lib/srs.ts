import { getVocab } from '../data/course'
import { dayKey } from './dates'
import { dueDay, isWeak } from './wordSchedule'
import type { WordStat } from './progress'
import type { VocabItem } from '../data/types'

export type { WordStat }

const hasSeen = (stat: WordStat) => stat.seen > 0

export function knownWords(stats: Record<string, WordStat>) {
  return Object.entries(stats)
    .filter(([, stat]) => hasSeen(stat))
    .map(([id, stat]) => ({ id, stat, item: getVocab(id) }))
    .sort((a, b) => (a.item?.bxr ?? '').localeCompare(b.item?.bxr ?? '', 'ru'))
}

/** В профиле сначала показываем слабые слова с наибольшим количеством ошибок. */
export function weakWords(stats: Record<string, WordStat>) {
  return Object.entries(stats)
    .filter(([, stat]) => isWeak(stat))
    .sort(([, a], [, b]) => b.errors - a.errors || a.lastErrorAt - b.lastErrorAt)
    .map(([id, stat]) => ({ id, stat, item: getVocab(id) }))
}

/** Старые записи без расписания готовы к первой проверке. */
export function dueWords(stats: Record<string, WordStat>, today = dayKey()): VocabItem[] {
  return Object.entries(stats)
    .filter(([, stat]) => hasSeen(stat) && dueDay(stat) <= today)
    .sort(
      ([, a], [, b]) =>
        dueDay(a).localeCompare(dueDay(b)) || Number(isWeak(b)) - Number(isWeak(a)) || b.errors - a.errors,
    )
    .map(([id]) => getVocab(id))
    .filter((item): item is VocabItem =>
      Boolean(item && !item.needsReview && item.pos !== 'sound' && item.pos !== 'letter'),
    )
}

export function pickReviewWords(stats: Record<string, WordStat>, limit = 10, today = dayKey()) {
  return dueWords(stats, today).slice(0, Math.max(0, limit))
}

/** Сколько слов пользователь вообще встречал. */
export function knownWordCount(stats: Record<string, WordStat>): number {
  return Object.values(stats).filter(hasSeen).length
}

/** Сколько слов требуют внимания (были ошибки). */
export function weakWordCount(stats: Record<string, WordStat>): number {
  return Object.values(stats).filter((s) => isWeak(s)).length
}

import { course, getVocab } from '../data/course'
import { makeRng, shuffle } from './rng'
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

/** В профиле и тренировке используем один порядок приоритета ошибок. */
export function weakWords(stats: Record<string, WordStat>) {
  return Object.entries(stats)
    .filter(([, stat]) => stat.errors > 0)
    .sort(([, a], [, b]) => b.errors - a.errors || a.lastErrorAt - b.lastErrorAt)
    .map(([id, stat]) => ({ id, stat, item: getVocab(id) }))
}

/**
 * Выбирает слова для «Повторения»: сначала те, где больше всего ошибок,
 * затем давно не встречавшиеся. Детерминировано при заданном `seed`,
 * чтобы список не менялся в середине подхода.
 */
export function pickReviewWords(
  stats: Record<string, WordStat>,
  limit = 10,
  seed = 1,
): VocabItem[] {
  const rng = makeRng(seed)

  const picked = weakWords(stats)
    .map(({ item }) => item)
    .filter((item): item is VocabItem => Boolean(item && !item.needsReview))
    .slice(0, limit)

  // 2) Добираем незнакомыми словами курса, если ошибок мало.
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((p) => p.id))
    const seenIds = new Set(Object.keys(stats))
    const fresh = [...course.vocab.values()].filter(
      (v) => !v.needsReview && !pickedIds.has(v.id) && !seenIds.has(v.id) && v.pos !== 'sound' && v.pos !== 'letter',
    )
    picked.push(...shuffle(fresh, rng).slice(0, limit - picked.length))
  }

  // 3) Если и этого мало — любые слова курса.
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((p) => p.id))
    const rest = [...course.vocab.values()].filter(
      (v) => !v.needsReview && !pickedIds.has(v.id) && v.pos !== 'sound' && v.pos !== 'letter',
    )
    picked.push(...shuffle(rest, rng).slice(0, limit - picked.length))
  }

  return picked
}

/** Сколько слов пользователь вообще встречал. */
export function knownWordCount(stats: Record<string, WordStat>): number {
  return Object.values(stats).filter(hasSeen).length
}

/** Сколько слов требуют внимания (были ошибки). */
export function weakWordCount(stats: Record<string, WordStat>): number {
  return Object.values(stats).filter((s) => s.errors > 0).length
}

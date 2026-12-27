import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { MatchExercise, VocabItem } from '../types'
import { choiceGroup, translationsOverlap } from './distractors'

export function buildMatch(
  rng: () => number,
  vocab: VocabItem[],
  size = 5,
  prefer?: Set<string>,
): MatchExercise | null {
  if (vocab.length && vocab.every(choiceGroup)) {
    const groups = [...new Set(vocab.map(choiceGroup))]
      .map((group) => vocab.filter((v) => choiceGroup(v) === group))
      .filter((items) => items.length >= 3)
    if (!groups.length) return null
    vocab = shuffle(groups, rng)[0]
  }
  const seenBxr = new Set<string>()
  const seenRu = new Set<string>()
  const unique = vocab.filter((v) => {
    const bxr = normalize(v.bxr)
    const ru = normalize(v.ru)
    if (v.needsReview || v.pos === 'sound' || v.pos === 'letter' || v.ru.length >= 30) return false
    if (seenBxr.has(bxr) || seenRu.has(ru)) return false
    seenBxr.add(bxr)
    seenRu.add(ru)
    return true
  })
  const ambiguous = new Set<string>()
  for (let i = 0; i < unique.length; i += 1) {
    for (let j = i + 1; j < unique.length; j += 1) {
      if (translationsOverlap(unique[i], unique[j])) {
        ambiguous.add(unique[i].id)
        ambiguous.add(unique[j].id)
      }
    }
  }
  const usable = unique.filter((v) => !ambiguous.has(v.id))
  if (usable.length < 3) return null
  // Сначала берём слова, которые ещё не встречались в этом уроке: сопоставление
  // закрывает до пяти слов сразу, это самый дешёвый способ добить покрытие.
  const prioritized = prefer
    ? [...usable.filter((v) => prefer.has(v.id)), ...usable.filter((v) => !prefer.has(v.id))]
    : usable
  const pairs = shuffle(prioritized, rng)
    .slice(0, Math.min(size, usable.length))
    .map((v) => ({ bxr: v.bxr, ru: v.ru, vocabId: v.id }))
  return { kind: 'match', id: `match:${pairs.map((p) => p.vocabId).join('_')}`, pairs }
}

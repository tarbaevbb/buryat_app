import type { Course, Exercise } from '../../data/types'
import { exerciseVocabIds } from '../../data/exercises'
import { buildReverseSelect } from '../../data/exercises/select'
import { hashString, makeRng } from '../../lib/rng'

type Drill = Exclude<Exercise, { kind: 'match' }>
export type Mistakes = Map<string, Drill>

/** У ошибки в предложении нет однозначного виновника. Повторяем всю фразу. */
export function rememberMistake(mistakes: Mistakes, task: Exercise, course: Course, pairId?: string) {
  const ids = exerciseVocabIds(task, course)
  const id = pairId ?? (ids.length === 1 ? ids[0] : undefined)
  if (task.kind === 'match') {
    const word = id && course.vocab.get(id)
    if (word) {
      const pool = task.pairs.map((p) => course.vocab.get(p.vocabId)!).filter(Boolean)
      const recall = buildReverseSelect(makeRng(hashString(task.id)), word, pool)
      if (recall) mistakes.set(word.id, recall)
    }
  } else {
    mistakes.set(id ?? task.id, task)
  }
  return id
}

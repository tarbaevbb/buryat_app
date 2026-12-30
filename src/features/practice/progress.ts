import type { GrammarLesson, Workshop, WorkshopTask } from '../../data/types'
import { account } from '../../lib/accountStorage'
import { normalize } from '../../lib/normalize'
import { hashString } from '../../lib/rng'

export type Mark = 'correct' | 'wrong' | 'shown'
export interface PracticeProgress {
  marks: (Mark | null)[]
  best: number | null
}

export function isAccepted(task: WorkshopTask, answer: string) {
  if (task.kind === 'self') return false
  if (task.kind === 'choice') return task.answers.includes(answer)
  const value = normalize(answer)
  return !!value && task.answers.some((key) => normalize(key) === value)
}

export function score(marks: PracticeProgress['marks']) {
  return marks.filter((mark) => mark === 'correct').length
}

export type PracticeSet = GrammarLesson | Workshop

const grammarKey = account.progress + ':grammar-v1'
const workshopsKey = account.progress + ':workshops-v1'

function storage(item: PracticeSet) {
  return 'unitId' in item
    ? { key: workshopsKey, id: item.unitId }
    : { key: grammarKey, id: item.id }
}

function readAll(key: string): Record<string, PracticeProgress & { version: number }> {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    // Хранилище отключено или повреждено.
  }
  return {}
}

export function readPractice(item: PracticeSet): PracticeProgress {
  const { key, id } = storage(item)
  const saved = readAll(key)[id]
  const count = item.tasks.length
  if (
    saved?.version === hashString(JSON.stringify(item.tasks)) &&
    Array.isArray(saved.marks) &&
    saved.marks.length === count &&
    saved.marks.every((mark) => [null, 'correct', 'wrong', 'shown'].includes(mark)) &&
    (saved.best === null ||
      (Number.isInteger(saved.best) && saved.best >= 0 && saved.best <= count))
  )
    return { marks: saved.marks, best: saved.best }
  return { marks: Array(count).fill(null), best: null }
}

export function savePractice(item: PracticeSet, progress: PracticeProgress) {
  const { key, id } = storage(item)
  const record = { ...progress, version: hashString(JSON.stringify(item.tasks)) }
  try {
    localStorage.setItem(key, JSON.stringify({ ...readAll(key), [id]: record }))
  } catch {
    // В этом случае результаты доступны до выхода из тренировки.
  }
}

export function clearPracticeResults() {
  try {
    localStorage.removeItem(workshopsKey)
    localStorage.removeItem(grammarKey)
  } catch {
    // Хранилище недоступно.
  }
}

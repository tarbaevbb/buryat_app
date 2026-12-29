import type { Workshop, WorkshopTask } from '../../data/types'
import { account } from '../../lib/accountStorage'
import { normalize } from '../../lib/normalize'
import { hashString } from '../../lib/rng'

export type Mark = 'correct' | 'wrong' | 'shown'
export interface WorkshopProgress {
  marks: (Mark | null)[]
  best: number | null
}

export function isAccepted(task: WorkshopTask, answer: string) {
  if (task.kind === 'self') return false
  if (task.kind === 'choice') return task.answers.includes(answer)
  const value = normalize(answer)
  return !!value && task.answers.some((key) => normalize(key) === value)
}

export function score(marks: WorkshopProgress['marks']) {
  return marks.filter((mark) => mark === 'correct').length
}

const key = account.progress + ':workshops-v1'

function readAll(): Record<string, WorkshopProgress & { version: number }> {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    // Хранилище отключено или повреждено.
  }
  return {}
}

export function readWorkshop(workshop: Workshop): WorkshopProgress {
  const saved = readAll()[workshop.unitId]
  const count = workshop.tasks.length
  if (
    saved?.version === hashString(JSON.stringify(workshop.tasks)) &&
    Array.isArray(saved.marks) &&
    saved.marks.length === count &&
    saved.marks.every((mark) => [null, 'correct', 'wrong', 'shown'].includes(mark)) &&
    (saved.best === null ||
      (Number.isInteger(saved.best) && saved.best >= 0 && saved.best <= count))
  )
    return { marks: saved.marks, best: saved.best }
  return { marks: Array(count).fill(null), best: null }
}

export function saveWorkshop(workshop: Workshop, progress: WorkshopProgress) {
  const record = { ...progress, version: hashString(JSON.stringify(workshop.tasks)) }
  try {
    localStorage.setItem(key, JSON.stringify({ ...readAll(), [workshop.unitId]: record }))
  } catch {
    // В этом случае результаты доступны до выхода из практикума.
  }
}

export function clearWorkshops() {
  try {
    localStorage.removeItem(key)
  } catch {
    // Хранилище недоступно.
  }
}

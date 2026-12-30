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

// Тот же порядок и учебные цели, что в 4c08d52. Переносим только известные версии.
const previousVersions = new Map<number, number>([
  [1778170577, 451508026], // Знакомство
  [610301432, 3863838642], // Числа и время
  [2068880211, 2072084458], // Семья
  [2487035368, 2356856120], // За столом
  [3357691818, 1978235821], // С вокзала в город
  [282177017, 1702172526], // Порядок слов
  [3569329962, 2619901511], // Личные частицы
  [2026425311, 3707322793], // Неустойчивое «н»
  [3081335673, 1720712770], // Винительный падеж
  [2737773511, 439096597], // Глаголы
  [4234389666, 3822966471], // Послелоги
])

function taskVersion(item: PracticeSet) {
  // Редактура пояснений не меняет то, как ученик выполнил задание.
  return hashString(JSON.stringify(item.tasks.map(({ kind, prompt, options, answers }) =>
    [kind, prompt, options, answers],
  )))
}

export function readPractice(item: PracticeSet): PracticeProgress {
  const { key, id } = storage(item)
  const saved = readAll(key)[id]
  const count = item.tasks.length
  const version = taskVersion(item)
  if (
    saved && typeof saved.version === 'number' &&
    (saved.version === version ||
      saved.version === previousVersions.get(version) ||
      saved.version === hashString(JSON.stringify(item.tasks))) &&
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
  const record = { ...progress, version: taskVersion(item) }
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

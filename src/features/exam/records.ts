import { getUnit } from '../../data/course'
import { account } from '../../lib/accountStorage'

const key = account.progress + ':exam-bests-v1'

function validScore(score: unknown): score is number {
  return typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100
}

function readBests() {
  const results = new Map<string, number>()
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return results
    for (const [unitId, score] of Object.entries(saved)) {
      const unit = getUnit(unitId)
      if (unit && validScore(score)) results.set(unit.id, score)
    }
  } catch {
    // Повреждённые или недоступные данные не мешают открыть экзамен.
  }
  return results
}

export function examBests(): Record<string, number> {
  return Object.fromEntries(readBests())
}

export function recordExam(unitId: string, percent: number) {
  const unit = getUnit(unitId)
  if (!unit || !validScore(percent)) return
  const bests = readBests()
  bests.set(unit.id, Math.max(bests.get(unit.id) ?? 0, percent))
  try {
    localStorage.setItem(key, JSON.stringify(Object.fromEntries(bests)))
  } catch {
    // Даже при запрете локального хранилища ученик увидит результат.
  }
}

export function clearExamResults() {
  try {
    localStorage.removeItem(key)
  } catch {
    // Хранилище недоступно.
  }
}

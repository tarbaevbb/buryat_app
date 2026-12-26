import { account } from '../../lib/accountStorage'

const key = account.progress + ':exam-bests-v1'

export function examBests(): Record<string, number> {
  try {
    const entries = Object.entries(JSON.parse(localStorage.getItem(key) ?? '{}'))
    const results: Record<string, number> = {}
    for (const [unitId, score] of entries) {
      if (typeof score === 'number' && Number.isInteger(score) && score >= 0 && score <= 100)
        results[unitId] = score
    }
    return results
  } catch {
    return {}
  }
}

export function recordExam(unitId: string, percent: number) {
  const bests = examBests()
  bests[unitId] = Math.max(bests[unitId] ?? 0, percent)
  try {
    localStorage.setItem(key, JSON.stringify(bests))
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

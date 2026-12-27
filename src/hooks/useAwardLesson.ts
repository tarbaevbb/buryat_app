import { useCallback } from 'react'
import { account } from '../lib/accountStorage'
import { isCloudEnabled } from '../lib/supabase'
import { mergeProgress, stateSignature, reviewXp } from '../lib/progress'
import { useProgress } from '../store/progressStore'
import { flushProgress } from './useCloudAuth'
import type { Summary } from '../features/lesson/LessonResultSheet'

export interface AwardInput {
  attemptId: string
  lessonId: string
  summary: Summary
}

export interface AwardResult {
  xp: number
  cloud: boolean
}

/** В браузере без Telegram результат остаётся локальным. */
export const syncLessons = isCloudEnabled && account.owner !== null

export function useAwardLesson() {
  return useCallback(({ lessonId, summary, attemptId }: AwardInput) => {
    useProgress.getState().awardLesson(
      {
        lessonId,
        score: summary.score,
        accuracy: summary.accuracy,
        xp: summary.xp,
      },
      syncLessons ? attemptId : undefined,
    )

    if (syncLessons) void flushProgress()
  }, [])
}

export interface ReviewAwardInput {
  id: string
  correct: number
  total: number
}

/**
 * Награда за подход в «Повторении». Считается так же, как за урок:
 * локально, затем подтверждение на сервере.
 */
export function useAwardReview(): (input: ReviewAwardInput) => Promise<AwardResult> {
  return useCallback(async ({ correct, total, id: attempt }) => {
    const id = syncLessons ? attempt : undefined
    useProgress.getState().awardReview(correct, total, id)
    if (id) await flushProgress()
    const award = useProgress.getState().lastAward
    return id && award?.id === id
      ? { xp: award.xp, cloud: true }
      : { xp: reviewXp(correct, total), cloud: false }
  }, [])
}

/** Хелпер для тестов: слияние снимков. */
export { mergeProgress, stateSignature }

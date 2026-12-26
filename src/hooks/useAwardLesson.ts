import { useCallback } from 'react'
import { awardReviewRemote } from '../lib/cloud'
import { account } from '../lib/accountStorage'
import { isCloudEnabled } from '../lib/supabase'
import { mergeProgress, stateSignature, type ProgressSnapshot } from '../lib/progress'
import { progressSnapshot, useProgress } from '../store/progressStore'
import { cloudStatus, flushProgress, trackAward } from './useCloudAuth'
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
    useProgress.getState().awardLesson({
      lessonId,
      score: summary.score,
      accuracy: summary.accuracy,
      xp: summary.xp,
    }, syncLessons ? attemptId : undefined)

    if (syncLessons) void flushProgress()
  }, [])
}

export interface ReviewAwardInput {
  correct: number
  total: number
  /** Статистика только по словам подхода. */
  wordStats: ProgressSnapshot['wordStats']
}

/**
 * Награда за подход в «Повторении». Считается так же, как за урок:
 * локально, затем подтверждение на сервере.
 */
export function useAwardReview(): (input: ReviewAwardInput) => Promise<AwardResult> {
  return useCallback(async ({ correct, total }) => {
    const local = useProgress.getState()
    local.awardReview(correct, total)
    const localXp = localXpFor(correct, total)

    if (!isCloudEnabled || cloudStatus() === 'disabled') {
      return { xp: localXp, cloud: false }
    }

    const server = await trackAward(awardReviewRemote(
      correct,
      total,
      progressSnapshot(useProgress.getState()).wordStats,
    ))
    if (!server) return { xp: localXp, cloud: false }

    await flushProgress()
    return { xp: server.xp, cloud: true }
  }, [])
}

/** Локальная формула XP за повторение — совпадает с fn_award_review. */
function localXpFor(correct: number, total: number): number {
  const safeCorrect = Math.max(0, Math.min(Math.floor(correct), Math.max(0, total)))
  const perfect = total > 0 && safeCorrect >= total
  return Math.min(20, 2 + safeCorrect + (perfect ? 3 : 0))
}

/** Хелпер для тестов: слияние снимков. */
export { mergeProgress, stateSignature }

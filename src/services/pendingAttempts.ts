import { awardAttemptRemote, awardReviewAttempt } from '../lib/cloud'
import type { ProgressState } from '../store/progressStore'

/** Очередь остаётся на устройстве до подтверждения итогового снимка сервером.
 * При повторной отправке используем прежние ID, в том числе после обрыва ответа.
 */
export async function sendPendingAttempts(
  state: Pick<ProgressState, 'pendingReviews' | 'pendingLessons'>,
  revision: string | null,
  changed: () => boolean,
) {
  let receipt = null
  for (const attempt of state.pendingReviews) {
    const xp = await awardReviewAttempt(attempt, revision)
    if (changed() || xp === null) return null
    receipt = { id: attempt.id, xp }
  }
  for (const attempt of state.pendingLessons) {
    const xp = await awardAttemptRemote(attempt, revision)
    if (changed() || xp === null) return null
    receipt = { id: attempt.id, xp }
  }
  return receipt
}

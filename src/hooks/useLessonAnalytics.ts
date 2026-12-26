import { useEffect } from 'react'
import type { SessionState } from '../store/sessionStore'
import { isCloudEnabled } from '../lib/supabase'
import { lessonStep, queueLessonStep } from '../lib/lessonAnalytics'

/** A step is counted once, even after errors, resuming or repeating a sync. */
export function useLessonAnalytics(session: SessionState, enabled = true) {
  useEffect(() => {
    if (!enabled || !isCloudEnabled) return
    const step = lessonStep(session)
    if (step) queueLessonStep(step)
  }, [session, enabled])
}

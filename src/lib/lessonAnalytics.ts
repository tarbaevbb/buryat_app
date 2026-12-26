import type { SupabaseClient } from '@supabase/supabase-js'
import { account } from './accountStorage'
import type { SessionState } from '../store/sessionStore'

/** Only course IDs and outcomes. Never send choices, typed answers, names or prompts. */
export interface LessonStep {
  attempt: string
  lesson: string
  position: number
  task: string
  wrong: boolean
  solved: boolean
  at: number
}

export function lessonStep(session: SessionState): LessonStep | undefined {
  const task = session.exercises[session.index]
  if (!task || !session.attemptId || session.phase === 'done') return
  return {
    lesson: session.lessonId,
    attempt: session.attemptId,
    position: session.index + 1,
    task: task.kind === 'match' ? 'match' : task.id,
    wrong: session.hadError,
    solved: session.phase === 'checked',
    at: Date.now(),
  }
}

// Bounded best-effort queue scoped to the Telegram account. A newer result for
// the same position must survive an in-flight request for the earlier one.
const key = account.progress + ':steps'
const limit = 300
type Queue = Record<string, LessonStep>
// Ignore corrupt entries instead of blocking the whole batch on an invalid uuid.
function isStep(id: string, value: unknown): value is LessonStep {
  if (!value || typeof value !== 'object') return false
  const step = value as LessonStep
  return (
    typeof step.attempt === 'string' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(step.attempt) &&
    Number.isInteger(step.position) &&
    step.position > 0 &&
    step.position <= 200 &&
    id === step.attempt + ':' + step.position &&
    typeof step.lesson === 'string' &&
    /^[a-z0-9_]+$/.test(step.lesson) &&
    typeof step.task === 'string' &&
    /^(match|[a-z0-9_-]+:[a-z0-9_]+(:\d+)?)$/.test(step.task) &&
    typeof step.solved === 'boolean' &&
    typeof step.wrong === 'boolean' &&
    Number.isSafeInteger(step.at) &&
    Object.keys(step).length === 7
  )
}

function load(): Queue {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    const queue: Queue = {}
    for (const [id, step] of Object.entries(value).slice(-limit)) {
      if (isStep(id, step)) queue[id] = step
    }
    return queue
  } catch {
    return {}
  }
}

function save(queue: Queue) {
  try {
    if (Object.keys(queue).length) localStorage.setItem(key, JSON.stringify(queue))
    else localStorage.removeItem(key)
  } catch {
    // Storage limits or a private browser must not block lesson progress.
  }
}

export function clearLessonSteps() {
  save({})
  return sending
}

export function queueLessonStep(step: LessonStep) {
  if (!account.owner) return
  const queue = load()
  const id = step.attempt + ':' + step.position
  queue[id] = step
  const ids = Object.keys(queue)
  for (const old of ids.slice(0, Math.max(ids.length - limit, 0))) delete queue[old]
  save(queue)
}

let sending: Promise<void> | undefined

export function flushLessonSteps(client: SupabaseClient, owner: number) {
  if (!account.owner || account.owner !== owner) return
  sending ??= send(client).finally(() => {
    sending = undefined
  })
  return sending
}

async function send(client: SupabaseClient) {
  try {
    for (let batch = 0; batch < limit / 50; batch++) {
      const entries = Object.entries(load()).slice(0, 50)
      if (!entries.length) return
      const { error } = await client.rpc('record_lesson_steps', { p_steps: entries.map(([, step]) => step) })
      if (error) return
      const queue = load()
      for (const [id, sent] of entries) {
        if (JSON.stringify(sent) === JSON.stringify(queue[id])) delete queue[id]
      }
      save(queue)
    }
  } catch {
    // Retry independently of XP on the next successful progress sync.
  }
}

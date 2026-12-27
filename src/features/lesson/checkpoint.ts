import { account } from '../../lib/accountStorage'
import { generateExercises, type GenerateOptions } from '../../data/exercises'
import type { Exercise } from '../../data/types'
import { hashString } from '../../lib/rng'
import type { SessionState } from '../../store/sessionStore'
import type { ProgressState } from '../../store/progressStore'

type Position = Pick<
  SessionState,
  'lessonId' | 'attemptId' | 'index' | 'phase' | 'results' | 'hadError' | 'mistakes' | 'firstTry'
>
export interface AnswerDraft {
  typed?: string
  wrongPicks?: string[]
  matched?: number[]
  selected?: string
  line?: string[]
  tried?: string
}
export interface AnswerProps {
  draft?: AnswerDraft
  onDraft?: (draft: AnswerDraft) => void
}
export interface Checkpoint {
  position: Position
  options: GenerateOptions
  revision: string | null
  signature: number
  total: number
  cardIndex: number
  answer: AnswerDraft
  missed: { index: number; pairId?: string }[]
}

const prefix = account.progress + ':unfinished:v1:'

function validAnswer(task: Exercise, draft: AnswerDraft) {
  if (!draft || typeof draft !== 'object' || (draft.tried !== undefined && typeof draft.tried !== 'string'))
    return false
  const valid = <T>(items: T[] = [], check: (item: T) => boolean) =>
    Array.isArray(items) && new Set(items).size === items.length && items.every(check)
  if (task.kind === 'select') {
    const accepted = task.acceptedAnswers ?? [task.answer]
    return (
      (draft.selected === undefined || (task.options.includes(draft.selected) && accepted.includes(draft.selected))) &&
      valid(draft.wrongPicks, (option) => task.options.includes(option) && !accepted.includes(option))
    )
  }
  if (task.kind === 'match')
    return valid(draft.matched, (index) => Number.isInteger(index) && !!task.pairs[index])
  if (task.gap) return draft.typed === undefined || (typeof draft.typed === 'string' && draft.typed.length <= 64)
  const tiles = task.tokens.map((token, i) => i + ':' + token)
  return valid(draft.line, (id) => tiles.includes(id))
}

function keys() {
  const entries: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i)
    if (name?.startsWith(prefix)) entries.push(name)
  }
  return entries
}

// The lesson is regenerated with the original input. Never load actions or questions from storage.
export function readCheckpoint(lessonId: string, progress: ProgressState) {
  try {
    const saved: Checkpoint = JSON.parse(localStorage.getItem(prefix + lessonId) ?? 'null')
    if (
      !saved ||
      saved.position.lessonId !== lessonId ||
      saved.revision !== progress.progressRevision ||
      saved.options.attempt !== (progress.lessonAttempts[lessonId] ?? 0)
    )
      return
    const { position: p, answer, missed } = saved
    const tasks = generateExercises(lessonId, 10, saved.options)
    const solved = p.index + Number(p.phase === 'checked')
    if (
      !Number.isInteger(p.index) ||
      !tasks[p.index] ||
      !['answering', 'checked'].includes(p.phase) ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(p.attemptId) ||
      typeof p.hadError !== 'boolean' ||
      !Number.isInteger(p.firstTry) ||
      p.firstTry < 0 ||
      p.firstTry > solved ||
      !Number.isInteger(saved.cardIndex) ||
      saved.cardIndex < 0 ||
      saved.cardIndex > 1 ||
      !Array.isArray(p.results) ||
      p.results.length !== solved ||
      p.results.some((r, i) => r.exerciseId !== tasks[i].id) ||
      !Array.isArray(missed) ||
      missed.length !== p.mistakes ||
      missed.some((m) => !tasks[m.index] || m.index > p.index) ||
      !validAnswer(tasks[p.index], answer) ||
      saved.total !== tasks.length ||
      hashString(JSON.stringify(tasks)) !== saved.signature
    )
      return
    return saved
  } catch {
    return
  }
}

export function latestCheckpoint(progress: ProgressState) {
  try {
    const recent = keys()
      .map((name) => {
        try {
          return {
            id: name.slice(prefix.length),
            at: Number(JSON.parse(localStorage.getItem(name) ?? 'null')?.at) || 0,
          }
        } catch {
          return { id: '', at: 0 }
        }
      })
      .sort((a, b) => b.at - a.at)
    for (const { id } of recent) {
      const saved = id && readCheckpoint(id, progress)
      if (saved) return saved
    }
  } catch {
    return
  }
}

export function clearCheckpoint(lessonId?: string) {
  try {
    if (lessonId) localStorage.removeItem(prefix + lessonId)
    else for (const name of keys()) localStorage.removeItem(name)
  } catch {
    /* unavailable storage */
  }
}

export function saveCheckpoint(saved: Checkpoint) {
  try {
    localStorage.setItem(prefix + saved.position.lessonId, JSON.stringify({ ...saved, at: Date.now() }))
    return true
  } catch {
    return false
  }
}

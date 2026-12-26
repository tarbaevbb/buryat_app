import { create } from 'zustand'
import type { Exercise } from '../data/types'

export type Phase = 'answering' | 'checked' | 'done'

export interface ExerciseResult {
  exerciseId: string
  correct: boolean
  wordIds: string[]
}

export interface SessionState {
  lessonId: string
  attemptId: string
  hadError: boolean
  exercises: Exercise[]
  index: number
  phase: Phase
  /** Всего ошибок в уроке (каждая неверная попытка). */
  mistakes: number
  /** Задания, закрытые с первой попытки. */
  firstTry: number
  results: ExerciseResult[]

  start: (lessonId: string, exercises: Exercise[]) => void
  /** Верная попытка: фиксируем результат и переводим в фазу проверки. */
  submitCorrect: (wordIds: string[]) => void
  /** Неверная попытка: только увеличиваем счётчики, задание остаётся открытым. */
  submitWrong: () => void
  next: () => void
  clear: () => void
}

export const useSession = create<SessionState>((set, get) => ({
  lessonId: '',
  attemptId: '',
  hadError: false,
  exercises: [],
  index: 0,
  phase: 'answering',
  mistakes: 0,
  firstTry: 0,
  results: [],

  start: (lessonId, exercises) =>
    set({
      lessonId,
      attemptId: crypto.randomUUID(),
      hadError: false,
      exercises,
      index: 0,
      phase: exercises.length ? 'answering' : 'done',
      mistakes: 0,
      firstTry: 0,
      results: [],
    }),

  submitCorrect: (wordIds) => {
    const state = get()
    if (state.phase !== 'answering') return
    const current = state.exercises[state.index]
    if (!current) return
    set({
      phase: 'checked',
      firstTry: state.firstTry + (state.hadError ? 0 : 1),
      results: [
        ...state.results,
        { exerciseId: current.id, correct: true, wordIds: wordIdsFor(current, wordIds) },
      ],
    })
  },

  submitWrong: () => {
    const state = get()
    if (state.phase !== 'answering' || !currentExercise(state)) return
    set({ mistakes: state.mistakes + 1, hadError: true })
  },

  next: () => {
    const state = get()
    if (state.phase !== 'checked') return
    if (state.index >= state.exercises.length - 1) {
      set({ phase: 'done', hadError: false })
      return
    }
    set({ index: state.index + 1, phase: 'answering', hadError: false })
  },

  clear: () =>
    set({
      lessonId: '',
      attemptId: '',
      hadError: false,
      exercises: [],
      index: 0,
      phase: 'answering',
      mistakes: 0,
      firstTry: 0,
      results: [],
    }),
}))

function wordIdsFor(exercise: Exercise, fallback: string[]): string[] {
  if (exercise.kind === 'match') return exercise.pairs.map((p) => p.vocabId)
  // У сборки фразы нет отдельных слов: статистику ведёт `exerciseVocabIds`
  // (через сегментацию), а здесь важно не смешивать id предложений и слов.
  if (exercise.kind === 'build') return fallback
  return exercise.relatedVocabIds ?? [exercise.vocabId]
}

/** Текущее задание. */
export function currentExercise(state: SessionState): Exercise | undefined {
  return state.exercises[state.index]
}

/** Та же формула, что в fn_award_lesson. Нулевой результат не считается рекордом. */
export function lessonXp(score: number, previousScore = 0) {
  return 10 + (score === 100 ? 5 : score >= 80 ? 3 : 0) + (score > previousScore ? 5 : 1)
}

export function sessionSummary(state: SessionState, previousScore = 0) {
  const total = state.exercises.length
  const score = total ? Math.round((state.firstTry / total) * 100) : 0
  // Повторные ошибки стоят сердец, но снижают точность только один раз за задание.
  const perfect = score === 100
  const xp = total ? lessonXp(score, previousScore) : 0
  return { total, score, accuracy: score, xp, perfect, mistakes: state.mistakes }
}

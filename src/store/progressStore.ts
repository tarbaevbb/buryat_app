import { getLesson } from '../data/course'
import { addWords, completedWords } from '../data/courseUpdates'
import { clearCheckpoint } from '../features/lesson/checkpoint'
import { clearFavorites } from '../lib/favorites'
import { clearPracticeResults } from '../features/practice/progress'
import { clearExamResults } from '../features/exam/records'
import { answerWord } from '../lib/wordSchedule'
import { create } from 'zustand'
import { account } from '../lib/accountStorage'
import { persist } from 'zustand/middleware'
import { dayKey, daysBetween } from '../lib/dates'
import {
  currentWordStats,
  nextStreak,
  reviewXp,
  type LessonResult,
  type ProgressSnapshot,
} from '../lib/progress'

export type { LessonResult } from '../lib/progress'

function clearLocalExtras() {
  clearCheckpoint()
  clearFavorites()
  clearExamResults()
  clearPracticeResults()
}

export interface AnswerCounters {
  source: string
  importedOk: number
  importedWrong: number
  ok: number
  wrong: number
}

/** Старые ответы учитываем в профиле, не приписывая им дату обновления приложения. */
export function localAnswers(state: ProgressState): AnswerCounters {
  return (
    state.answers ?? {
      source: crypto.randomUUID(),
      importedOk: state.totalExercises - state.totalMistakes,
      importedWrong: state.totalMistakes,
      ok: 0,
      wrong: 0,
    }
  )
}

export interface PendingLesson {
  material?: LessonResult['material']
  id: string
  lessonId: string
  score: number
}

export interface PendingReview {
  id: string
  correct: number
  total: number
}

interface LessonAwards {
  goalProgress: { xp: number; until: number } | null
  dailyGoal: number | null
  goalPending: boolean
  pendingReviews: PendingReview[]
  pendingLessons: PendingLesson[]
  lastAward: { id: string; xp: number } | null
}

export interface ProgressState extends ProgressSnapshot, LessonAwards {
  progressRevision: string | null
  answers: AnswerCounters | null
  /** Заголовок профиля — из Telegram, хранится локально для offline-режима. */
  displayName: string
  /** Подпись последнего снимка, отправленного в облако (для авто-синка). */
  syncedSignature: string | null
  /**
   * Сброс был выполнен, но облако ещё не подтвердило его (не было сети).
   * Пока флаг стоит, синхронизация сначала обнуляет прогресс на сервере —
   * иначе облако вернуло бы старые XP.
   */
  resetPending: boolean
  /**
   * Общая точность: считается по заданиям, а не по словам.
   * В облако передаются только собственные счётчики этого хранилища.
   */
  totalMistakes: number
  totalExercises: number
  /** Сколько раз запускали урок — соль для перемешивания заданий. */
  lessonAttempts: Record<string, number>

  awardLesson: (result: Omit<LessonResult, 'completedAt'>, attemptId?: string) => void
  awardReview: (correct: number, total: number, id?: string) => void
  recordWord: (wordId: string, correct: boolean) => void
  /**
   * Учитывает завершённое задание для общей точности.
   * `hadError: true` — в задании были ошибки, `false` — решено с первой попытки.
   */
  recordAttempt: (hadError: boolean) => void
  setDisplayName: (name: string) => void
  /** Заменяет прогресс результатом слияния с облаком. */
  applySnapshot: (snapshot: ProgressSnapshot) => void
  markSynced: (signature: string) => void
  /** Сброс: чистит прогресс и помечает, что облако нужно обнулить. */
  reset: () => void
  /**
   * Очистка локальных данных без пометки сброса.
   *
   * Нужна при смене Telegram-аккаунта на общем устройстве: прогресс
   * предыдущего пользователя надо убрать, но его облако трогать нельзя —
   * `reset()` поставил бы `resetPending` и обнулил чужой аккаунт.
   */
  clearLocal: () => void
  markResetSynced: () => void
}

/** Поля состояния, нужные для начисления XP (есть и в сторе, и в хранилище). */
interface XpCarrier extends ProgressSnapshot {
  totalMistakes: number
  totalExercises: number
}

export interface PersistedState extends XpCarrier, LessonAwards {
  progressRevision: string | null
  answers: AnswerCounters | null
  displayName: string
  syncedSignature: string | null
  resetPending: boolean
  /**
   * Сколько раз урок запускали. Нужен, чтобы повторное прохождение давало
   * другой набор заданий, а не тот же самый. Локальная величина — в облако
   * не уходит: это способ перемешивания, а не прогресс.
   */
  lessonAttempts: Record<string, number>
}

/** В v3 убрали гемы, в v4 перенумеровали уроки, в v5 убрали жизни. */
function migrateProgress(persisted: unknown, version: number): PersistedState {
  const saved = (persisted ?? {}) as Partial<PersistedState> & {
    gems?: number
    hearts?: number
    heartsUpdatedAt?: number
  }
  const { gems: _gems, hearts: _hearts, heartsUpdatedAt: _timer, ...state } = saved

  const lessons = state.lessons ?? {}
  return {
    ...emptyPersisted(),
    ...state,
    lessons: version < 4 ? remapReorderedLessonProgress(lessons) : lessons,
    resetPending: version >= 4 && state.resetPending === true,
    // У старых версий подпись зависела от количества жизней.
    syncedSignature: null,
  }
}

/** Сохраняет пройденные уроки при перенумерации первых трёх разделов. */
function remapReorderedLessonProgress(lessons: Record<string, LessonResult>): Record<string, LessonResult> {
  const remapId = (id: string) =>
    id
      .replace(/^u1l/, 'tmp-l')
      .replace(/^u2l/, 'u1l')
      .replace(/^u3l/, 'u2l')
      .replace(/^tmp-l/, 'u3l')
  return Object.fromEntries(
    Object.entries(lessons).map(([id, result]) => {
      const lessonId = remapId(id)
      return [lessonId, { ...result, lessonId }]
    }),
  )
}

function currentLessons(lessons: ProgressSnapshot['lessons']) {
  return Object.fromEntries(Object.entries(lessons).map(([id, lesson]) => {
    if (!lesson.material) return [id, lesson]
    return [id, { ...lesson, material: { ...lesson.material, words: completedWords(lesson) } }]
  }))
}

function emptyPersisted(): PersistedState {
  return {
    xp: 0,
    streak: 0,
    lastActiveDay: null,
    lessons: {},
    dailyGoal: null,
    goalProgress: null,
    goalPending: false,
    pendingReviews: [],
    pendingLessons: [],
    lastAward: null,
    dailyXp: {},
    wordStats: {},
    progressRevision: null,
    answers: null,
    totalMistakes: 0,
    totalExercises: 0,
    displayName: '',
    syncedSignature: null,
    resetPending: false,
    lessonAttempts: {},
  }
}

/** Выбирает из состояния только синхронизируемые поля. */
export function progressSnapshot(state: XpCarrier | PersistedState | ProgressSnapshot): ProgressSnapshot {
  return {
    xp: state.xp,
    streak: state.streak,
    lastActiveDay: state.lastActiveDay,
    lessons: state.lessons,
    dailyXp: state.dailyXp,
    wordStats: state.wordStats,
  }
}

/** Общая точка начисления XP: обновляет всё, что зависит от опыта. */
function grantXp(state: XpCarrier, xp: number, streak: number, today: string) {
  return {
    xp: state.xp + xp,
    dailyXp: { ...state.dailyXp, [today]: (state.dailyXp[today] ?? 0) + xp },
    streak,
    lastActiveDay: today,
  }
}

export const useProgress = create<ProgressState>()(
  persist(
    (set, get) => ({
      ...emptyPersisted(),

      awardLesson: (result, attemptId) => {
        const today = dayKey()
        set((state) => {
          if (attemptId && state.pendingLessons.some((item) => item.id === attemptId)) return state
          const prev = state.lessons[result.lessonId]
          const lesson = getLesson(result.lessonId)
          const material = lesson ? addWords(lesson, prev) : undefined
          const bestScore = Math.max(prev?.score ?? 0, result.score)
          return {
            // Одна запись в хранилище для результата и очереди, в том числе при закрытии Mini App.
            pendingLessons: attemptId
              ? [
                  ...state.pendingLessons,
                  { id: attemptId, lessonId: result.lessonId, score: result.score, material },
                ]
              : state.pendingLessons,
            lessons: {
              ...state.lessons,
              [result.lessonId]: {
                lessonId: result.lessonId,
                ...(material ? { material } : {}),
                score: bestScore,
                accuracy: Math.max(prev?.accuracy ?? 0, result.accuracy),
                xp: (prev?.xp ?? 0) + result.xp,
                completedAt: Date.now(),
              },
            },
            // Счётчик попыток нужен только для перемешивания заданий.
            lessonAttempts: {
              ...state.lessonAttempts,
              [result.lessonId]: (state.lessonAttempts[result.lessonId] ?? 0) + 1,
            },
            ...grantXp(
              state,
              result.xp,
              nextStreak(state.streak, state.lastActiveDay, today, daysBetween),
              today,
            ),
          }
        })
      },

      awardReview: (correct, total, id) => {
        const today = dayKey()
        set((state) => {
          if (id && state.pendingReviews.some((item) => item.id === id)) return state
          const xp = reviewXp(correct, total)
          return {
            pendingReviews: id ? [...state.pendingReviews, { id, correct, total }] : state.pendingReviews,
            ...grantXp(state, xp, nextStreak(state.streak, state.lastActiveDay, today, daysBetween), today),
          }
        })
      },

      recordWord: (wordId, correct) => {
        set(({ wordStats }) => ({
          wordStats: { ...wordStats, [wordId]: answerWord(wordStats[wordId], correct) },
        }))
      },

      recordAttempt: (hadError) => {
        set((state) => {
          const answers = localAnswers(state)
          const field = hadError ? 'wrong' : 'ok'
          return {
            answers: { ...answers, [field]: answers[field] + 1 },
            totalExercises: state.totalExercises + 1,
            totalMistakes: state.totalMistakes + (hadError ? 1 : 0),
          }
        })
      },

      setDisplayName: (name) => set({ displayName: name }),

      applySnapshot: (snapshot) => set({ ...snapshot }),

      markSynced: (signature) => set({ syncedSignature: signature }),

      reset: () => {
        clearLocalExtras()
        set({ ...emptyPersisted(), progressRevision: get().progressRevision, resetPending: true })
      },

      clearLocal: () => {
        clearLocalExtras()
        set({ ...emptyPersisted(), resetPending: false })
      },

      markResetSynced: () => set({ resetPending: false }),
    }),
    {
      name: account.progress,
      version: 5,
      merge: (saved, current) => {
        const state = { ...current, ...(saved as Partial<PersistedState>) }
        return { ...state, lessons: currentLessons(state.lessons), wordStats: currentWordStats(state.wordStats) }
      },
      partialize: (state) => {
        const {
          awardLesson: _al,
          awardReview: _ar,
          recordWord: _rw,
          recordAttempt: _ra,
          setDisplayName: _sd,
          applySnapshot: _as,
          markSynced: _ms,
          clearLocal: _cl,
          markResetSynced: _mrs,
          reset: _rs,
          ...rest
        } = state
        return rest as PersistedState
      },
      migrate: migrateProgress,
    },
  ),
)

/** Размер недельного и общего XP — реэкспорт удобных хелперов. */
export { levelFromXp, weekXp, reviewXp } from '../lib/progress'

export function completedLessonCount(lessons: Record<string, LessonResult>): number {
  return Object.keys(lessons).length
}

/**
 * Переносит прогресс из старого ключа `buryat-progress-v1`, если он есть,
 * а новый ещё пуст. Вызывается один раз при старте приложения.
 */
export function migrateLegacyProgress(): void {
  const LEGACY_KEY = 'buryat-progress-v1'
  try {
    if (account.owner || localStorage.getItem('buryat-auth-v1')) return
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return

    const current = useProgress.getState()
    // Переносим только если в новом сторе ещё нет прогресса.
    if (current.xp > 0 || Object.keys(current.lessons).length > 0) return

    const parsed = JSON.parse(raw) as { state?: unknown }
    if (!parsed?.state) return
    const state = migrateProgress(parsed.state, 1)
    useProgress.setState({
      ...state,
      lessons: currentLessons(state.lessons),
      wordStats: currentWordStats(state.wordStats),
    })
  } catch {
    // Битые данные не должны мешать запуску.
  }
}

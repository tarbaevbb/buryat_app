import type { AnswerCounters, PendingLesson, PendingReview } from '../store/progressStore'
import { supabase } from './supabase'
import type { ProgressSnapshot, WordStat } from './progress'
import { currentWordId, storedWordId, grandpaId, oldGrandpaId } from '../data/wordIds'
import type { LessonMaterial } from '../data/courseUpdates'
import { MAX_HEARTS, emptySnapshot, currentWordStats } from './progress'

function storedMaterial(material: LessonMaterial) {
  return { ...material, words: [...new Set(material.words.map(storedWordId))].sort() }
}

function storedStats(stats: Record<string, WordStat>) {
  if (!stats[grandpaId]) return stats
  const { [grandpaId]: stat, ...rest } = currentWordStats(stats)
  return { ...rest, [oldGrandpaId]: stat }
}

export interface LeaderboardRow {
  rank: number
  userId: string
  firstName: string | null
  username: string | null
  photoUrl: string | null
  weekXp: number
  isMe: boolean
}

/** Серверные значения после начисления награды. */
export interface AwardResponse {
  xp: number
  streak: number
  totalXp: number
}

function num(value: unknown, fallback = 0): number {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

/** Приводит ответ сервера к строгому виду. */
function parseAward(data: unknown): AwardResponse | null {
  const row = (Array.isArray(data) ? data[0] : data) as Record<string, unknown> | null
  if (!row) return null
  return {
    xp: num(row.xp),
    streak: num(row.streak),
    totalXp: num(row.total_xp ?? row.level_xp),
  }
}

/** Загружает недельный лидерборд. */
export async function fetchLeaderboard(limit = 50): Promise<LeaderboardRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('fn_leaderboard_week', { p_limit: limit })
  if (error) {
    console.warn('[cloud] лидерборд недоступен:', error.message)
    return []
  }
  return (data ?? []).map((row: Record<string, unknown>) => ({
    rank: num(row.rank),
    userId: String(row.user_id),
    firstName: (row.first_name as string) ?? null,
    username: (row.username as string) ?? null,
    photoUrl: (row.photo_url as string) ?? null,
    weekXp: num(row.week_xp),
    isMe: Boolean(row.is_me),
  }))
}

/** Повторный запрос с тем же ID возвращает прежнюю награду. */
export async function awardAttemptRemote(
  attempt: PendingLesson,
  revision: string | null,
): Promise<number | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc(attempt.material ? 'fn_award_material' : 'fn_award_attempt', {
    ...(attempt.material ? { p_material: storedMaterial(attempt.material) } : {}),
    p_attempt_id: attempt.id,
    p_lesson_id: attempt.lessonId,
    p_score: attempt.score,
    p_revision: revision,
  })
  if (error || !Number.isSafeInteger(data) || data < 0) return null
  return data
}

export async function awardReviewAttempt(
  attempt: PendingReview,
  revision: string | null,
): Promise<number | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('fn_review_attempt', {
    p_id: attempt.id,
    p_correct: attempt.correct,
    p_total: attempt.total,
    p_revision: revision,
  })
  return error || !Number.isSafeInteger(data) || data < 0 ? null : data
}

/** Начисляет награду за подход в «Повторении». Считает БД. */
export async function awardReviewRemote(
  correct: number,
  total: number,
  wordStats: Record<string, WordStat>,
): Promise<AwardResponse | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('fn_award_review', {
    p_correct: correct,
    p_total: total,
    p_word_errors: storedStats(wordStats),
  })
  if (error) {
    console.warn('[cloud] не удалось начислить награду за повторение:', error.message)
    return null
  }
  return parseAward(data)
}

/**
 * Полный снимок прогресса с сервера.
 * Возвращает null, если облако недоступно (тогда работаем локально).
 */
export async function fetchRemoteProgress(
  answers: AnswerCounters,
): Promise<
  | (ProgressSnapshot & {
      goalProgress: { xp: number; until: number } | null
      dailyGoal: number | null
      totalExercises: number
      totalMistakes: number
      progressRevision: string | null
    })
  | null
> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('fn_sync_progress', {
    p_source: answers.source,
    p_imported_ok: answers.importedOk,
    p_imported_wrong: answers.importedWrong,
    p_ok: answers.ok,
    p_wrong: answers.wrong,
  })
  if (error) {
    console.warn('[cloud] не удалось прочитать прогресс:', error.message)
    return null
  }
  const snapshot = parseSnapshot(data)
  if (!snapshot) return null
  const { totalExercises, totalMistakes } = data
  if (
    !Number.isSafeInteger(totalExercises) ||
    !Number.isSafeInteger(totalMistakes) ||
    totalMistakes < 0 ||
    totalExercises < totalMistakes
  )
    return null
  const progressRevision = data.progressRevision ?? null
  if (progressRevision !== null && typeof progressRevision !== 'string') return null
  const goalProgress =
    Number.isSafeInteger(data.goalProgress?.xp) && Number.isSafeInteger(data.goalProgress?.until)
      ? { xp: data.goalProgress.xp, until: data.goalProgress.until }
      : null
  return {
    ...snapshot,
    goalProgress,
    dailyGoal: [10, 20, 40].includes(data.dailyGoal) ? data.dailyGoal : null,
    totalExercises,
    totalMistakes,
    progressRevision,
  }
}

/** Отправляет снимок прогресса. Идемпотентно: XP не удваивается. */
export async function pushProgress(
  snapshot: ProgressSnapshot,
  progressRevision: string | null = null,
  dailyGoal?: number,
): Promise<ProgressSnapshot | null> {
  if (!supabase) return null
  const { data, error } = await supabase.rpc('fn_push_progress', {
    payload: { ...serializeSnapshot(snapshot), progressRevision, ...(dailyGoal ? { dailyGoal } : {}) },
  })
  if (error) {
    console.warn('[cloud] не удалось отправить прогресс:', error.message)
    return null
  }
  return parseSnapshot(data)
}

/** Сбрасывает прогресс в облаке. */
export async function resetRemoteProgress(): Promise<boolean> {
  if (!supabase) return false
  const { error } = await supabase.rpc('fn_reset_progress')
  if (error) {
    console.warn('[cloud] не удалось сбросить прогресс:', error.message)
    return false
  }
  return true
}

/* ------------------------------------------------------------------ *
 * Сериализация снимка
 * ------------------------------------------------------------------ */

/**
 * `lessons` — объект на клиенте, массив на сервере: RPC перебирает
 * jsonb_array_elements.
 *
 * Отправляем только то, что сервер действительно обрабатывает:
 * сердца, факты прохождения уроков и статистику слов. XP, серию
 * и `dailyXp` сервер считает сам — если их прислать, они будут
 * проигнорированы (проверено тестами в scripts/check-migrations.sh).
 * Без этого достаточно было бы прислать `{"xp": 50000000}` и накрутить
 * себе опыт.
 */
function serializeSnapshot(snapshot: ProgressSnapshot) {
  return {
    hearts: snapshot.hearts,
    heartsUpdatedAt: snapshot.heartsUpdatedAt,
    lessons: Object.values(snapshot.lessons).map((l) => ({
      lessonId: l.lessonId,
      ...(l.material ? { material: storedMaterial(l.material) } : {}),
      score: l.score,
      accuracy: l.accuracy,
    })),
    wordStats: storedStats(snapshot.wordStats),
  }
}

/** Разбор ответа `fn_fetch_progress` / `fn_push_progress`. */
function parseSnapshot(data: unknown): ProgressSnapshot | null {
  if (!data || typeof data !== 'object') return null
  const raw = data as Record<string, unknown>
  // Неполный ответ нельзя принимать за подтверждение нулевого баланса.
  if (!Number.isSafeInteger(raw.xp) || Number(raw.xp) < 0 || !Array.isArray(raw.lessons)) return null
  const base = emptySnapshot()
  const lessons: ProgressSnapshot['lessons'] = {}
  const rawLessons = raw.lessons
  if (Array.isArray(rawLessons)) {
    for (const item of rawLessons as Record<string, unknown>[]) {
      const id = String(item.lessonId ?? '')
      if (!id) continue
      const material = item.material as { version?: unknown; words?: unknown; exerciseVersion?: unknown } | null
      lessons[id] = {
        ...(typeof material?.version === 'string' &&
        Array.isArray(material.words) &&
        material.words.every((w) => typeof w === 'string')
          ? {
              material: {
                version: material.version,
                words: [...new Set(material.words.map(currentWordId))].sort(),
                ...(typeof material.exerciseVersion === 'number' && Number.isSafeInteger(material.exerciseVersion) &&
                  material.exerciseVersion > 1 ? { exerciseVersion: material.exerciseVersion } : {}),
              },
            }
          : {}),
        lessonId: id,
        score: num(item.score),
        accuracy: num(item.accuracy),
        xp: num(item.xp),
        completedAt: num(item.completedAt),
      }
    }
  }

  const wordStats: Record<string, WordStat> = {}
  const rawWords = (raw.wordStats ?? {}) as Record<string, Record<string, unknown>>
  for (const [id, stat] of Object.entries(rawWords)) {
    const schedule = stat?.schedule as WordStat['schedule']
    wordStats[id] = {
      ...(schedule &&
      Number.isSafeInteger(schedule.at) &&
      schedule.at > 0 &&
      schedule.at <= 8639999999999999 &&
      Number.isInteger(schedule.step) &&
      schedule.step >= 0 &&
      schedule.step <= 5
        ? { schedule }
        : {}),
      errors: num(stat?.errors),
      seen: num(stat?.seen),
      lastErrorAt: num(stat?.lastErrorAt),
    }
  }

  const dailyXp: Record<string, number> = {}
  const rawDaily = (raw.dailyXp ?? {}) as Record<string, unknown>
  for (const [day, xp] of Object.entries(rawDaily)) {
    dailyXp[day] = num(xp)
  }

  return {
    xp: num(raw.xp, base.xp),
    hearts: Math.min(MAX_HEARTS, Math.max(0, num(raw.hearts, base.hearts))),
    heartsUpdatedAt: num(raw.heartsUpdatedAt, base.heartsUpdatedAt),
    streak: num(raw.streak, base.streak),
    lastActiveDay: (raw.lastActiveDay as string | null) ?? null,
    lessons,
    dailyXp,
    wordStats: currentWordStats(wordStats),
  }
}

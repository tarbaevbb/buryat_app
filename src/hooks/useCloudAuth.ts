import { useEffect, useState } from 'react'
import { isCloudEnabled, signInWithTelegram, signOut, supabase, type CloudUser } from '../lib/supabase'
import {
  awardReviewAttempt,
  awardAttemptRemote,
  fetchRemoteProgress,
  pushProgress,
  resetRemoteProgress,
} from '../lib/cloud'
import {
  newerSchedule,
  fullSignature,
  mergeProgress,
  heartsNow,
  type ProgressSnapshot,
} from '../lib/progress'
import { localAnswers, progressSnapshot, useProgress } from '../store/progressStore'
import { clearLessonSteps, flushLessonSteps } from '../lib/lessonAnalytics'
import { initDataRaw, tgUser } from '../telegram/init'

export type CloudStatus = 'disabled' | 'connecting' | 'online' | 'offline'

export interface CloudAuth {
  status: CloudStatus
  user: CloudUser | null
  retry: () => void
}

interface AuthSnapshot {
  status: CloudStatus
  user: CloudUser | null
}

const initial: AuthSnapshot = {
  status: isCloudEnabled ? 'connecting' : 'disabled',
  user: null,
}

let snapshot: AuthSnapshot = initial
let inFlight: Promise<void> | null = null
let started = false
const listeners = new Set<() => void>()

function setSnapshot(next: Partial<AuthSnapshot>): void {
  snapshot = { ...snapshot, ...next }
  listeners.forEach((l) => l())
  if (next.status === 'online' && snapshot.user?.tgId && supabase)
    void flushLessonSteps(supabase, snapshot.user.tgId)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Определяет, совпадает ли сохранённая сессия с текущим Telegram-аккаунтом.
 *
 * Для каждого аккаунта используется отдельный ключ. Дополнительно проверяем
 * владельца сессии до первого чтения и отправки прогресса.
 *
 * Возвращает:
 *   'ok'          — сессия принадлежит текущему пользователю;
 *   'mismatch'    — сессия от другого аккаунта, нужен повторный вход;
 *   'unknown'     — сверить не с чем (в браузере нет initData), доверяем сессии.
 */
export function checkSessionOwner(
  sessionTgId: number | null | undefined,
  currentTgId: number | null | undefined,
): 'ok' | 'mismatch' | 'unknown' {
  // Вне Telegram initData пустой — работаем как в обычном браузере.
  if (!currentTgId) return 'unknown'
  // В сессии нет tg_id: старые записи или иной способ входа.
  if (!sessionTgId) return 'mismatch'
  return sessionTgId === currentTgId ? 'ok' : 'mismatch'
}

/**
 * Убирает данные предыдущего пользователя на этом устройстве.
 * Облако не трогаем: `clearLocal` не ставит флаг сброса.
 */
async function dropForeignSession(): Promise<void> {
  clearLessonSteps()
  useProgress.getState().clearLocal()
  await signOut()
}

function hasLessonChanges(local: ProgressSnapshot, remote: ProgressSnapshot): boolean {
  return Object.values(local.lessons).some(({ lessonId, score, accuracy, material }) => {
    const saved = remote.lessons[lessonId]
    return (
      !saved ||
      score > saved.score ||
      accuracy > saved.accuracy ||
      (material?.exerciseVersion ?? 1) > (saved.material?.exerciseVersion ?? 1) ||
      (!!material && (!saved.material || material.words.some((id) => !saved.material!.words.includes(id))))
    )
  })
}

function needsUpload(local: ProgressSnapshot, remote: ProgressSnapshot): boolean {
  if (hasLessonChanges(local, remote) || heartsNow(local) > heartsNow(remote)) return true
  return Object.entries(local.wordStats).some(([id, word]) => {
    const saved = remote.wordStats[id]
    return (
      !saved ||
      word.seen > saved.seen ||
      word.errors > saved.errors ||
      word.lastErrorAt > saved.lastErrorAt ||
      ((word.schedule?.at !== saved.schedule?.at || word.schedule?.step !== saved.schedule?.step) &&
        newerSchedule(word.schedule, saved.schedule) === word.schedule)
    )
  })
}

async function reconcile(): Promise<boolean> {
  // Если во время запроса выдали награду или сбросили прогресс, читаем заново.
  for (;;) {
    if (useProgress.getState().resetPending) {
      if (!(await resetRemoteProgress())) return false
      useProgress.getState().markResetSynced()
      continue
    }

    const state = useProgress.getState()
    const answers = localAnswers(state)
    // Сохраняем идентификатор до запроса, чтобы повтор после обрыва был безопасным.
    if (!state.answers) useProgress.setState({ answers })
    const goal = state.dailyGoal
    const local = progressSnapshot(state)
    const changed = () => {
      const state = useProgress.getState()
      return (
        state.resetPending ||
        state.dailyXp !== local.dailyXp ||
        state.answers !== answers ||
        state.lessons !== local.lessons ||
        state.dailyGoal !== goal
      )
    }
    let remote = await fetchRemoteProgress(answers)
    if (changed()) continue
    if (!remote) return false

    // После исправления импорта старый снимок нельзя сливать по максимумам.
    if (remote.progressRevision && remote.progressRevision !== state.progressRevision) {
      clearLessonSteps()
      useProgress.setState({
        ...remote,
        answers: { ...answers, importedOk: 0, importedWrong: 0 },
        lessonAttempts: {},
        pendingLessons: [],
        pendingReviews: [],
        goalPending: false,
        lastAward: null,
        syncedSignature: fullSignature(remote),
      })
      return true
    }

    // Сначала начисляем каждую попытку. Иначе общий снимок импортирует новый урок
    // со второй наградой. До подтверждения снимка сохраняем очередь целиком.
    let lastAward = state.lastAward
    if (state.pendingLessons.length || state.pendingReviews.length) {
      for (const attempt of state.pendingReviews) {
        const xp = await awardReviewAttempt(attempt, remote.progressRevision)
        if (changed()) break
        if (xp === null) return false
        lastAward = { id: attempt.id, xp }
      }
      if (changed()) continue
      for (const attempt of state.pendingLessons) {
        const xp = await awardAttemptRemote(attempt, remote.progressRevision)
        if (changed()) break
        if (xp === null) return false
        lastAward = { id: attempt.id, xp }
      }
      if (changed()) continue
      remote = await fetchRemoteProgress(answers)
      if (changed()) continue
      if (!remote) return false
      if (remote.progressRevision !== state.progressRevision) return false
    }

    const goalChange = state.goalPending && goal && goal !== remote.dailyGoal ? goal : undefined
    const confirmed =
      goalChange || needsUpload(local, remote)
        ? await pushProgress(mergeProgress(local, remote), remote.progressRevision, goalChange)
        : remote
    if (changed()) continue
    if (!confirmed || hasLessonChanges(local, confirmed)) return false

    // Учитываем ответы, сделанные во время запроса. XP за уроки и по дням
    // рассчитывает сервер, локальные оценки могут быть завышены.
    const current = progressSnapshot(useProgress.getState())
    const merged = mergeProgress(current, confirmed)
    const result = {
      ...merged,
      totalExercises: remote.totalExercises,
      totalMistakes: remote.totalMistakes,
      xp: confirmed.xp,
      dailyXp: confirmed.dailyXp,
      lessons: confirmed.lessons,
    }
    useProgress.setState({
      ...result,
      pendingLessons: [],
      pendingReviews: [],
      dailyGoal: goalChange ?? remote.dailyGoal,
      goalProgress: remote.goalProgress,
      goalPending: false,
      lastAward,
      syncedSignature: fullSignature(result),
    })
    return true
  }
}

/** Единственный вход в облако на всё приложение. */
async function connect(): Promise<void> {
  if (!isCloudEnabled) {
    setSnapshot({ status: 'disabled' })
    return
  }
  if (inFlight) return inFlight

  inFlight = (async () => {
    if (snapshot.status !== 'online') setSnapshot({ status: 'connecting' })

    const tg = tgUser()
    const currentTgId = tg?.id ?? null

    const { data } = (await supabase!.auth.getSession()) ?? { data: { session: null } }

    if (data.session) {
      const meta = data.session.user.user_metadata ?? {}
      const sessionTgId = meta.tg_id ? Number(meta.tg_id) : null

      // Не используем чужую сессию даже при повреждении локальных данных.
      if (checkSessionOwner(sessionTgId, currentTgId) === 'mismatch') {
        await dropForeignSession()
      } else {
        setSnapshot({
          user: {
            id: data.session.user.id,
            tgId: sessionTgId ?? 0,
            firstName: (meta.first_name as string) ?? null,
            username: (meta.username as string) ?? null,
            photoUrl: null,
          },
        })
        setSnapshot({ status: (await reconcile()) ? 'online' : 'offline' })
        return
      }
    }

    // Имя из Telegram пишем локально только когда точно знаем, что прогресс
    // на устройстве принадлежит этому же пользователю (см. выше) либо пуст.
    const progress = useProgress.getState()
    if (tg?.first_name && !progress.displayName) progress.setDisplayName(tg.first_name)

    const raw = initDataRaw()
    if (!raw) {
      setSnapshot({ status: 'offline' })
      return
    }

    const cloudUser = await signInWithTelegram(raw)
    if (!cloudUser) {
      setSnapshot({ status: 'offline' })
      return
    }

    setSnapshot({ user: cloudUser })
    if (cloudUser.firstName) useProgress.getState().setDisplayName(cloudUser.firstName)
    setSnapshot({ status: (await reconcile()) ? 'online' : 'offline' })
  })().finally(() => {
    inFlight = null
  })

  return inFlight
}

/**
 * Хук авторизации: только читает состояние. Вход выполняет `bootstrapCloud()`
 * один раз при старте приложения.
 */
export function useCloudAuth(): CloudAuth {
  const [state, setState] = useState<AuthSnapshot>(snapshot)

  useEffect(() => {
    setState(snapshot)
    return subscribe(() => setState(snapshot))
  }, [])

  return {
    status: state.status,
    user: state.user,
    retry: () => {
      void connect()
    },
  }
}

/** Текущий статус облака без подписки — для не-React кода. */
export function cloudStatus(): CloudStatus {
  return snapshot.status
}

/** Даже без локальных изменений на другом устройстве могли пройти урок. */
export async function flushProgress(): Promise<boolean> {
  if (!isCloudEnabled) return false
  await connect()
  return cloudStatus() === 'online'
}

/** Сбрасывает прогресс и в облаке, чтобы он не вернулся при следующем входе. */
export async function resetProgressEverywhere(): Promise<boolean> {
  // reset() ставит флаг resetPending — он гарантирует, что облако
  // будет обнулено (сейчас или при первой возможности).
  const previousSteps = clearLessonSteps()
  useProgress.getState().reset()

  if (!isCloudEnabled) return true

  // Дождаться прежних запросов, чтобы они не вернули старые уроки после сброса.
  if (previousSteps) await previousSteps
  if (inFlight) await inFlight
  return !useProgress.getState().resetPending || flushProgress()
}

/**
 * Запуск облака и авто-синхронизации. Вызывается один раз из main.tsx.
 *
 * Авто-синхронизация: при возврате в приложение (visibilitychange),
 * при появлении сети (online) и раз в минуту — как страховка от
 * потерянных результатов в офлайне.
 */
export function bootstrapCloud(): void {
  if (started) return
  started = true

  void connect()

  if (!isCloudEnabled) return

  const onFocus = () => void flushProgress()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onFocus()
    else if (snapshot.status === 'online' && snapshot.user?.tgId && supabase)
      void flushLessonSteps(supabase, snapshot.user.tgId)
  })
  window.addEventListener('online', onFocus)
  window.addEventListener('focus', onFocus)
  window.addEventListener('pageshow', onFocus)
  window.setInterval(() => void flushProgress(), 60_000)
}

/** Слияние для тестов: переиспользует чистую функцию из lib/progress. */
export function mergeSnapshots(local: ProgressSnapshot, remote: ProgressSnapshot): ProgressSnapshot {
  return mergeProgress(local, remote)
}

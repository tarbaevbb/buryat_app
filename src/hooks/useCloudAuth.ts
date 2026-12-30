import { useEffect, useState } from 'react'
import { isCloudEnabled, supabase, type CloudUser } from '../lib/supabase'
import { clearLessonSteps, flushLessonSteps } from '../lib/lessonAnalytics'
import { useProgress } from '../store/progressStore'
import { resolveCloudUser } from '../services/authService'
import { reconcileProgress } from '../services/progressSync'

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

/** Единственный вход в облако на всё приложение. */
async function connect(): Promise<void> {
  if (!isCloudEnabled) {
    setSnapshot({ status: 'disabled' })
    return
  }
  if (inFlight) return inFlight

  inFlight = (async () => {
    if (snapshot.status !== 'online') setSnapshot({ status: 'connecting' })

    const user = await resolveCloudUser()
    if (!user) {
      setSnapshot({ status: 'offline', user: null })
      return
    }
    setSnapshot({ user })
    setSnapshot({ status: (await reconcileProgress()) ? 'online' : 'offline' })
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

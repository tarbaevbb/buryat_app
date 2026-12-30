import { signInWithTelegram, signOut, supabase, type CloudUser } from '../lib/supabase'
import { useProgress } from '../store/progressStore'
import { clearLessonSteps } from '../lib/lessonAnalytics'
import { initDataRaw, tgUser } from '../telegram/init'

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

export async function resolveCloudUser(): Promise<CloudUser | null> {
  if (!supabase) return null
  const tg = tgUser()
  const { data } = await supabase.auth.getSession()
  const session = data.session
  if (session) {
    const meta = session.user.user_metadata ?? {}
    const sessionTgId = meta.tg_id ? Number(meta.tg_id) : null
    if (checkSessionOwner(sessionTgId, tg?.id) === 'mismatch') {
      await dropForeignSession()
    } else {
      return {
        id: session.user.id,
        tgId: sessionTgId ?? 0,
        firstName: (meta.first_name as string) ?? null,
        username: (meta.username as string) ?? null,
        photoUrl: null,
      }
    }
  }

  const progress = useProgress.getState()
  if (tg?.first_name && !progress.displayName) progress.setDisplayName(tg.first_name)
  const raw = initDataRaw()
  if (!raw) return null
  const user = await signInWithTelegram(raw)
  if (user?.firstName) useProgress.getState().setDisplayName(user.firstName)
  return user
}

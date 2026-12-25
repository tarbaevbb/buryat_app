/** Выбор локального хранилища до создания Zustand и Supabase.
 * ID из WebApp задаёт только ключ. При входе сервер проверяет подпись initData.
 */
const progressKey = 'buryat-progress-v2'
const sessionKey = 'buryat-auth-v1'

export function storageKeys(id: number | undefined) {
  const owner = id && Number.isSafeInteger(id) && id > 0 ? id : null
  const suffix = owner ? 'tg-' + owner : 'guest'
  return {
    owner,
    progress: progressKey + ':' + suffix,
    session: sessionKey + ':' + suffix,
  }
}

export function migrateSharedProgress(storage: Storage, keys: ReturnType<typeof storageKeys>) {
  if (storage.getItem(keys.progress) !== null) return
  const saved = storage.getItem(progressKey)
  if (!saved) return
  const session = storage.getItem(sessionKey)
  if (keys.owner) {
    // Снимок без владельца мог остаться от старой локальной версии.
    if (!session) return
    const user = JSON.parse(session)?.user
    if (Number(user?.user_metadata?.tg_id) !== keys.owner) return
  } else if (session) {
    return
  }
  storage.setItem(keys.progress, saved)
}

const webApp = typeof window === 'undefined' ? undefined : window.Telegram?.WebApp
export const account = storageKeys(webApp?.initData ? webApp.initDataUnsafe?.user?.id : undefined)

try {
  migrateSharedProgress(localStorage, account)
} catch {
  // Повреждённый JSON или запрет на хранилище не должны мешать загрузке облака.
}

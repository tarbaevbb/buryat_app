import { afterEach, describe, expect, it, vi } from 'vitest'
import { migrateSharedProgress, storageKeys } from './accountStorage'

const saved = JSON.stringify({ version: 4, state: { xp: 174, resetPending: true } })
const first = storageKeys(123)
const second = storageKeys(456)

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.resetModules()
})

describe('Изоляция прогресса Telegram', () => {
  it('не относит старые результаты без сессии к новому аккаунту', () => {
    localStorage.setItem('buryat-progress-v2', saved)
    migrateSharedProgress(localStorage, first)
    expect(localStorage.getItem(first.progress)).toBeNull()
    expect(localStorage.getItem('buryat-progress-v2')).toBe(saved)
    const guest = storageKeys(undefined)
    migrateSharedProgress(localStorage, guest)
    expect(localStorage.getItem(guest.progress)).toBe(saved)
  })

  it('переносит снимок только в профиль владельца старой сессии', () => {
    localStorage.setItem('buryat-progress-v2', saved)
    localStorage.setItem('buryat-auth-v1', JSON.stringify({user:{user_metadata:{tg_id:123}}}))
    const guest = storageKeys(undefined)
    for (const account of [first,second,guest]) migrateSharedProgress(localStorage, account)
    expect(localStorage.getItem(first.progress)).toBe(saved)
    expect(localStorage.getItem(second.progress)).toBeNull()
    expect(localStorage.getItem(guest.progress)).toBeNull()
    expect(first.session).not.toBe(second.session)
    localStorage.setItem(first.progress,'{}')
    migrateSharedProgress(localStorage, first)
    expect(localStorage.getItem(first.progress)).toBe('{}')
  })

  it('пропускает v1 и v2 в Telegram и восстанавливает собственные офлайн-уроки', async () => {
    const open = async (id: number) => {
      vi.resetModules()
      vi.stubGlobal('Telegram', {WebApp:{initData:'signed',initDataUnsafe:{user:{id}}}})
      const { useProgress,migrateLegacyProgress } = await import('../store/progressStore')
      migrateLegacyProgress()
      return useProgress.getState()
    }
    localStorage.setItem('buryat-progress-v1',saved)
    localStorage.setItem('buryat-progress-v2',saved)
    const a = await open(123)
    expect(a.xp).toBe(0)
    expect(a.resetPending).toBe(false)
    a.awardLesson({lessonId:'intro1',score:100,accuracy:100,xp:20})
    expect((await open(456)).xp).toBe(0)
    expect((await open(123)).xp).toBe(20)
  })
})

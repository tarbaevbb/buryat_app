import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptySnapshot } from '../lib/progress'

/**
 * Фейковый Supabase: подменяем `.rpc`, чтобы проверить поведение
 * синхронизации — особенно сценарий «сброс сделан в офлайне».
 */
interface Call {
  fn: string
  args: Record<string, unknown>
}

const calls: Call[] = []
let online = true
let failPush = false
let onFetch: (() => void) | undefined
let remoteState: Record<string, unknown> = {}

vi.mock('../telegram/init', () => ({ tgUser: () => ({ id: 1 }), initDataRaw: () => '' }))

vi.mock('../lib/supabase', () => ({
  isCloudEnabled: true,
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: 'test', user_metadata: { tg_id: 1 } } } } }),
      getUser: () => Promise.resolve({ data: { user: null } }),
      signOut: () => Promise.resolve(),
    },
    rpc: (fn: string, args: Record<string, unknown> = {}) => {
      calls.push({ fn, args })
      if (!online) return Promise.resolve({ data: null, error: { message: 'offline' } })
      if (fn === 'fn_sync_progress') {
        const mistakes = Number(args.p_wrong) + Number(args.p_imported_wrong)
        const data = {
          totalMistakes: mistakes,
          totalExercises: mistakes + Number(args.p_ok) + Number(args.p_imported_ok),
          ...remoteState,
        }
        onFetch?.()
        return Promise.resolve({ data, error: null })
      }
      if (fn === 'fn_push_progress') {
        if (failPush) return Promise.resolve({ data: null, error: { message: 'offline' } })
        const payload = args.payload as { lessons: object[] }
        remoteState = { ...remoteState, ...payload, xp: 15, lessons: payload.lessons.map(
          (lesson) => ({ ...lesson, xp: 15 }),
        ) }
        return Promise.resolve({ data: remoteState, error: null })
      }
      if (fn === 'fn_reset_progress') {
        remoteState = { xp: 0, lessons: [] }
        return Promise.resolve({ data: null, error: null })
      }
      return Promise.resolve({ data: null, error: null })
    },
  },
}))

// Импортируем после мока.
const { flushProgress, resetProgressEverywhere } = await import('./useCloudAuth')
const { useProgress, progressSnapshot } = await import('../store/progressStore')

beforeEach(() => {
  calls.length = 0
  online = true
  failPush = false
  onFetch = undefined
  remoteState = { xp: 0, lessons: [] }
  useProgress.getState().reset()
  useProgress.getState().markResetSynced()
})

describe('flushProgress', () => {
  it('заменяет старый импорт исправленным снимком один раз, затем отправляет новые уроки', async () => {
    useProgress.getState().awardLesson({ lessonId:'u3l1', score:100, accuracy:100, xp:20 })
    useProgress.getState().recordWord('old', false)
    remoteState = {xp: 136, lessons: [{lessonId:'intro1',score:100,accuracy:100,xp:20}], progressRevision:'new'}
    expect(await flushProgress()).toBe(true)
    expect(Object.keys(useProgress.getState().lessons)).toEqual(['intro1'])
    expect(useProgress.getState().wordStats).toEqual({})
    expect(calls.map(c=>c.fn)).toEqual(['fn_sync_progress'])
    useProgress.getState().awardLesson({ lessonId:'intro2', score:100, accuracy:100, xp:20 })
    expect(await flushProgress()).toBe(true)
    expect(calls.find(c=>c.fn==='fn_push_progress')?.args.payload).toMatchObject({progressRevision:'new'})
    useProgress.getState().clearLocal()
  })

  it('импортирует точность профиля и не отправляет полученные итоги как новые ответы', async () => {
    useProgress.setState({ totalExercises: 6, totalMistakes: 1 })
    remoteState = { xp: 158, lessons: [], totalExercises: 10, totalMistakes: 2 }
    await flushProgress()
    expect(useProgress.getState().totalExercises).toBe(10)
    expect(calls[0].args).toMatchObject({ p_imported_ok: 5, p_imported_wrong: 1, p_ok: 0, p_wrong: 0 })
    useProgress.getState().recordAttempt(false)
    remoteState = { ...remoteState, totalExercises: 11 }
    await flushProgress()
    expect(calls[1].args).toEqual({ ...calls[0].args, p_ok: 1 })
    expect(useProgress.getState().totalExercises).toBe(11)
  })

  it('сохраняет ответ, сделанный во время чтения отчёта', async () => {
    onFetch = () => {
      onFetch = undefined
      useProgress.getState().recordAttempt(true)
    }
    await flushProgress()
    expect(useProgress.getState().totalMistakes).toBe(1)
    expect(calls[1].args.p_wrong).toBe(1)
  })

  it('заменяет 192 локальных XP подтверждёнными 158 без повторной отправки уроков', async () => {
    const lessons = Array.from({ length: 9 }, (_, i) => ({
      lessonId: String(i), score: 80, accuracy: 80, xp: i === 8 ? 14 : 18,
    }))
    for (const lesson of lessons) useProgress.getState().awardLesson(lesson)
    useProgress.getState().awardLesson({ ...lessons[8], xp: 34 })
    expect(useProgress.getState().xp).toBe(192)
    remoteState = { lessons, xp: 158, dailyXp: { '2026-12-24': 158 } }
    expect(await flushProgress()).toBe(true)
    const state = useProgress.getState()
    expect(state.xp).toBe(158)
    expect(state.dailyXp).toEqual(remoteState.dailyXp)
    expect(Object.keys(state.lessons)).toHaveLength(9)
    expect(state.lessons['8'].xp).toBe(14)
    expect(calls.map(c => c.fn)).toEqual(['fn_sync_progress'])
  })

  it('получает XP с другого устройства без локальных изменений', async () => {
    await flushProgress()
    remoteState = { xp: 158, lessons: [] }
    await flushProgress()
    expect(useProgress.getState().xp).toBe(158)
  })

  it('сохраняет локальный урок при обрыве отправки и догружает один раз', async () => {
    useProgress.getState().awardLesson({ lessonId: 'intro2', score: 0, accuracy: 48, xp: 10 })
    failPush = true
    expect(await flushProgress()).toBe(false)
    expect(useProgress.getState().xp).toBe(10)
    expect(useProgress.getState().syncedSignature).toBeNull()
    failPush = false
    calls.length = 0
    await Promise.all([flushProgress(), flushProgress()])
    await flushProgress()
    expect(useProgress.getState().xp).toBe(15)
    expect(calls.filter(c => c.fn === 'fn_push_progress')).toHaveLength(1)
  })

  it('перечитывает облако, если урок завершился во время загрузки', async () => {
    onFetch = () => {
      onFetch = undefined
      const lesson = { lessonId: 'intro2', score: 0, accuracy: 48, xp: 11 }
      useProgress.getState().awardLesson(lesson)
      remoteState = { lessons: [lesson], xp: 11 }
    }
    await flushProgress()
    expect(useProgress.getState().xp).toBe(11)
    expect(calls.map(c => c.fn)).toEqual(['fn_sync_progress', 'fn_sync_progress'])
  })

  it('отправляет снимок, когда есть изменения', async () => {
    useProgress.getState().awardLesson({ lessonId: 'u3l1', score: 100, accuracy: 100, xp: 15 })
    const ok = await flushProgress()
    expect(ok).toBe(true)
    expect(calls.some((c) => c.fn === 'fn_push_progress')).toBe(true)
  })

  it('не отправляет повторно, если ничего не изменилось', async () => {
    useProgress.getState().awardLesson({ lessonId: 'u3l1', score: 100, accuracy: 100, xp: 15 })
    await flushProgress()
    calls.length = 0
    const again = await flushProgress()
    expect(again).toBe(true)
    expect(calls.filter((c) => c.fn === 'fn_push_progress')).toHaveLength(0)
  })

  it('сообщает о неудаче, когда сервер недоступен', async () => {
    online = false
    useProgress.getState().awardLesson({ lessonId: 'u3l1', score: 100, accuracy: 100, xp: 15 })
    expect(await flushProgress()).toBe(false)
  })

  it('после сброса обнуляет облако, а не заливает пустой снимок поверх старых XP', async () => {
    // В облаке остался старый прогресс.
    remoteState = { xp: 500, hearts: 5, streak: 8, lessons: [], dailyXp: {}, wordStats: {} }

    useProgress.getState().reset() // resetPending = true
    const ok = await flushProgress()

    expect(ok).toBe(true)
    const reset = calls.find((c) => c.fn === 'fn_reset_progress')
    expect(reset).toBeDefined()
    // Пустой снимок поверх старых данным не отправлялся.
    expect(calls.some((c) => c.fn === 'fn_push_progress')).toBe(false)
    expect(useProgress.getState().resetPending).toBe(false)
  })

  it('повторный flush после сброса уже не трогает облако', async () => {
    remoteState = { xp: 500 }
    useProgress.getState().reset()
    await flushProgress()
    calls.length = 0
    await flushProgress()
    expect(calls.filter((c) => c.fn === 'fn_reset_progress')).toHaveLength(0)
  })
})

describe('resetProgressEverywhere', () => {
  it('чистит локально и в облаке', async () => {
    useProgress.getState().awardLesson({ lessonId: 'u3l1', score: 100, accuracy: 100, xp: 40 })
    useProgress.getState().recordWord('ger', false)
    remoteState = { xp: 40 }

    const ok = await resetProgressEverywhere()

    expect(ok).toBe(true)
    const s = useProgress.getState()
    expect(s.xp).toBe(0)
    expect(s.streak).toBe(0)
    expect(Object.keys(s.lessons)).toHaveLength(0)
    expect(Object.keys(s.wordStats)).toHaveLength(0)
    expect(calls.some((c) => c.fn === 'fn_reset_progress')).toBe(true)
    expect(s.resetPending).toBe(false)
  })

  it('в офлайне оставляет флаг, чтобы облако обнулилось позже', async () => {
    online = false
    remoteState = { xp: 777 }

    const ok = await resetProgressEverywhere()

    expect(ok).toBe(false)
    expect(useProgress.getState().xp).toBe(0)
    expect(useProgress.getState().resetPending).toBe(true)

    // Сеть вернулась — при следующей синхронизации облако обнуляется.
    online = true
    calls.length = 0
    const synced = await flushProgress()
    expect(synced).toBe(true)
    expect(calls.some((c) => c.fn === 'fn_reset_progress')).toBe(true)
    expect(useProgress.getState().resetPending).toBe(false)
  })

  it('после офлайн-сброса облако не возвращает старые XP', async () => {
    online = false
    remoteState = { xp: 777, hearts: 12, streak: 20 }
    await resetProgressEverywhere()

    online = true
    await flushProgress()

    const s = useProgress.getState()
    // Главное: старый прогресс не «воскрес».
    expect(s.xp).toBe(0)
    expect(s.streak).toBe(0)
  })
})

describe('снимок прогресса', () => {
  it('включает только синхронизируемые поля', () => {
    const snapshot = progressSnapshot(useProgress.getState())
    expect(snapshot).toEqual({
      xp: expect.any(Number),
      hearts: expect.any(Number),
      heartsUpdatedAt: expect.any(Number),
      streak: expect.any(Number),
      lastActiveDay: null,
      lessons: {},
      dailyXp: {},
      wordStats: {},
    })
    expect(Object.keys(snapshot)).toEqual(Object.keys(emptySnapshot()))
  })
})

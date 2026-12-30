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
let onAttempt: ((args: Record<string, unknown>) => number | null) | undefined
let reviewReceipt: number|null=null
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
      if (fn === 'fn_award_attempt' || fn === 'fn_award_material') return Promise.resolve({ data: onAttempt?.(args), error: null })
      if (fn === 'fn_review_attempt') {
        return Promise.resolve({data:reviewReceipt,error:null})
      }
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
  reviewReceipt=null
  failPush = false
  onFetch = undefined
  onAttempt = undefined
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
      remoteState = { lessons: [useProgress.getState().lessons.intro2], xp: 11 }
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

it('повторяет потерянный запрос с прежним ID и подтверждает серверные XP, включая повтор урока',async()=>{
  online=false
  const result={lessonId:'intro1',score:100,accuracy:100,xp:20}
  useProgress.getState().awardLesson(result,'first')
  useProgress.getState().awardLesson(result,'second')
  expect(await flushProgress()).toBe(false)
  expect(useProgress.getState().pendingLessons.map(x=>x.id)).toEqual(['first','second'])
  const receipts=new Map<string,number>()
  const today=new Date().toISOString().slice(0,10)
  let loseResponse=true
  online=true
  onAttempt=({p_attempt_id,p_material})=>{
    const id=String(p_attempt_id)
    if(!receipts.has(id)){
      receipts.set(id,receipts.size ? 16 : 20)
      const xp=[...receipts.values()].reduce((a,b)=>a+b)
      remoteState={xp,lessons:[{...result,material:p_material,xp}],dailyXp:{[today]:xp}}
    }
    if(loseResponse){loseResponse=false;return null}
    return receipts.get(id)!
  }
  expect(await flushProgress()).toBe(false)
  expect(useProgress.getState().pendingLessons).toHaveLength(2)
  expect(await flushProgress()).toBe(true)
  expect(await flushProgress()).toBe(true)
  expect(calls.filter(c=>c.fn==='fn_award_material').map(c=>c.args.p_attempt_id)).toEqual(['first','first','second'])
  expect(useProgress.getState()).toMatchObject({
    xp:36, dailyXp:{[today]:36}, pendingLessons:[],lastAward:{id:'second',xp:16},lessons:{intro1:{xp:36}},
  })
  expect(calls.some(c=>c.fn==='fn_push_progress')).toBe(false)
})

it('после обрыва сохраняет ID повторения до подтверждения и принимает XP сервера один раз',async()=>{
  online=false
  useProgress.getState().awardReview(10,10,'review')
  useProgress.getState().awardReview(10,10,'review')
  expect(useProgress.getState().xp).toBe(15)
  expect(await flushProgress()).toBe(false)
  online=true
  expect(await flushProgress()).toBe(false)
  expect(useProgress.getState().pendingReviews).toHaveLength(1)
  reviewReceipt=15
  remoteState={xp:15,lessons:[]}
  expect(await flushProgress()).toBe(true)
  expect(await flushProgress()).toBe(true)
  expect(calls.filter(c=>c.fn==='fn_review_attempt').map(c=>c.args.p_id)).toEqual(['review','review'])
  expect(useProgress.getState()).toMatchObject({xp:15,pendingReviews:[]})
})

it('синхронизирует цель и новые слова даже без изменения XP и оценки',async()=>{
  const lesson={lessonId:'intro1',score:90,accuracy:90,xp:18,completedAt:42}
  remoteState={xp:18,dailyGoal:10,lessons:[{...lesson,material:{version:'a',words:['one']}}]}
  const updated={...lesson,material:{version:'b',words:['one','two']}}
  useProgress.setState({xp:18,lessons:{intro1:updated},dailyGoal:40,goalPending:true})
  expect(await flushProgress()).toBe(true)
  expect(calls.find(c=>c.fn==='fn_push_progress')?.args.payload).toMatchObject({
    dailyGoal:40,lessons:[{lessonId:'intro1',material:updated.material}],
  })
  useProgress.getState().clearLocal()
  expect(await flushProgress()).toBe(true)
  expect(useProgress.getState()).toMatchObject({dailyGoal:40,goalPending:false,lessons:{intro1:{material:updated.material}}})
})

it('передаёт выполненное обновление без изменения словаря, XP или оценки', async () => {
  const lesson = { lessonId: 'intro6', score: 90, accuracy: 90, xp: 18, completedAt: 42 }
  const material = { version: 'abc', words: [] }
  remoteState = { xp: 18, lessons: [{ ...lesson, material }] }
  const updated = { ...lesson, material: { ...material, exerciseVersion: 2 } }
  useProgress.setState({ xp: 18, lessons: { intro6: updated } })
  expect(await flushProgress()).toBe(true)
  expect(calls.find((c) => c.fn === 'fn_push_progress')?.args.payload).toMatchObject({
    lessons: [{ lessonId: 'intro6', material: updated.material }],
  })
  useProgress.getState().clearLocal()
  expect(await flushProgress()).toBe(true)
  expect(useProgress.getState().lessons.intro6.material).toEqual(updated.material)
})

it('прерывает отправку старой очереди при сбросе между двумя наградами', async () => {
  const result = { lessonId: 'intro1', score: 100, accuracy: 100, xp: 20 }
  useProgress.getState().awardLesson(result, 'one')
  useProgress.getState().awardLesson(result, 'two')
  onAttempt = () => {
    useProgress.getState().reset()
    return 20
  }
  expect(await flushProgress()).toBe(true)
  expect(calls.map((call) => call.fn)).toEqual([
    'fn_sync_progress', 'fn_award_material', 'fn_reset_progress', 'fn_sync_progress',
  ])
  expect(useProgress.getState()).toMatchObject({ xp: 0, pendingLessons: [], lastAward: null })
})

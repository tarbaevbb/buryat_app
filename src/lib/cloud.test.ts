import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_HEARTS, emptySnapshot } from './progress'

/**
 * Фейковый Supabase: перехватывает `.rpc(...)` и записывает вызовы,
 * чтобы проверить, что клиент шлёт правильные аргументы и корректно
 * разбирает ответы.
 */
interface RpcCall {
  fn: string
  args: Record<string, unknown>
}

const answers = { source: 'test', importedOk: 0, importedWrong: 0, ok: 0, wrong: 0 }
const calls: RpcCall[] = []
let handler: (fn: string, args: Record<string, unknown>) => { data: unknown; error: unknown }

vi.mock('./supabase', () => ({
  isCloudEnabled: true,
  supabase: {
    rpc: (fn: string, args: Record<string, unknown>) => {
      calls.push({ fn, args })
      return Promise.resolve(handler(fn, args))
    },
  },
}))

const cloud = await import('./cloud')

beforeEach(() => {
  calls.length = 0
  handler = () => ({ data: null, error: null })
})

describe('cloud: лидерборд', () => {
  it('разбирает строки рейтинга', async () => {
    handler = () => ({
      data: [
        {
          rank: 1,
          user_id: 'u1',
          first_name: 'Бэлиг',
          username: 'belig',
          photo_url: null,
          week_xp: 120,
          is_me: true,
        },
      ],
      error: null,
    })
    const rows = await cloud.fetchLeaderboard(10)
    expect(calls[0]).toEqual({ fn: 'fn_leaderboard_week', args: { p_limit: 10 } })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ rank: 1, weekXp: 120, isMe: true, firstName: 'Бэлиг' })
  })

  it('возвращает пустой список при ошибке', async () => {
    handler = () => ({ data: null, error: { message: 'нет сети' } })
    expect(await cloud.fetchLeaderboard()).toEqual([])
  })
})

describe('cloud: награды', () => {
  const attempt = { id: 'attempt', lessonId:'u3l1',score:100 }
  it('отправляет ID попытки и результат без клиентской оценки XP',async()=>{
    handler=()=>({data:16,error:null})
    expect(await cloud.awardAttemptRemote(attempt,'revision')).toBe(16)
    expect(calls[0]).toEqual({fn:'fn_award_attempt',args:{p_attempt_id:'attempt',p_lesson_id:'u3l1',p_score:100,p_revision:'revision'}})
  })

  it('читает ответ fn_award_review', async () => {
    handler = () => ({ data: [{ xp: 15, streak: 2, total_xp: 415 }], error: null })
    const res = await cloud.awardReviewRemote(10, 10, {})
    expect(calls[0].fn).toBe('fn_award_review')
    expect(res?.xp).toBe(15)
  })

  it('терпит ответ-объект вместо массива', async () => {
    handler = () => ({ data: { xp: 7, streak: 1, total_xp: 7 }, error: null })
    const res = await cloud.awardReviewRemote(5, 8, {})
    expect(res?.xp).toBe(7)
  })

  it('возвращает null при ошибке сервера', async () => {
    handler = () => ({ data: null, error: { message: 'boom' } })
    expect(await cloud.awardAttemptRemote(attempt,null)).toBeNull()
    expect(await cloud.awardReviewRemote(1, 1, {})).toBeNull()
  })
})

describe('cloud: снимок прогресса', () => {
  const remotePayload = {
    xp: 300,
    totalExercises: 6,
    totalMistakes: 1,
    hearts: 4,
    heartsUpdatedAt: 1_700_000_000_000,
    streak: 9,
    lastActiveDay: '2026-05-05',
    lessons: [
      { lessonId: 'u3l1', score: 95, accuracy: 90, xp: 22, completedAt: 1000 },
      { lessonId: '', score: 10, accuracy: 10, xp: 1 }, // мусор — должен отфильтроваться
    ],
    dailyXp: { '2026-05-05': 22 },
    wordStats: { ger: { errors: 2, seen: 3, lastErrorAt: 500 } },
  }

  it('разбирает снимок и приводит типы', async () => {
    handler = () => ({ data: remotePayload, error: null })
    const snap = await cloud.fetchRemoteProgress(answers)
    expect(snap?.xp).toBe(300)
    expect(snap?.hearts).toBe(4)
    expect(snap?.lessons.u3l1.score).toBe(95)
    // Пустой lessonId отброшен.
    expect(Object.keys(snap?.lessons ?? {})).toEqual(['u3l1'])
    expect(snap?.wordStats.ger).toEqual({ errors: 2, seen: 3, lastErrorAt: 500 })
    expect(snap?.dailyXp['2026-05-05']).toBe(22)
  })

  it('ограничивает сердца диапазоном 0..MAX_HEARTS', async () => {
    handler = () => ({ data: { ...remotePayload, hearts: 99 }, error: null })
    expect((await cloud.fetchRemoteProgress(answers))?.hearts).toBe(MAX_HEARTS)

    handler = () => ({ data: { ...remotePayload, hearts: -3 }, error: null })
    expect((await cloud.fetchRemoteProgress(answers))?.hearts).toBe(0)
  })

  it('отклоняет пустое подтверждение вместо обнуления XP', async () => {
    handler = () => ({ data: {}, error: null })
    expect(await cloud.fetchRemoteProgress(answers)).toBeNull()
    expect(await cloud.pushProgress(emptySnapshot())).toBeNull()
  })

  it('возвращает null при ошибке', async () => {
    handler = () => ({ data: null, error: { message: 'offline' } })
    expect(await cloud.fetchRemoteProgress(answers)).toBeNull()
  })

  it('сериализует уроки как массив и отправляет снимок', async () => {
    handler = () => ({ data: remotePayload, error: null })
    const snapshot = {
      ...emptySnapshot(),
      xp: 42,
      lessons: { u3l1: { lessonId: 'u3l1', score: 80, accuracy: 75, xp: 18, completedAt: 5 } },
    }
    await cloud.pushProgress(snapshot)

    const args = calls[0].args.payload as Record<string, unknown>
    expect(Array.isArray(args.lessons)).toBe(true)
    expect((args.lessons as unknown[])[0]).toMatchObject({ lessonId: 'u3l1', score: 80 })
    // completedAt и xp на сервере не нужны — награду считает он сам.
    expect((args.lessons as Record<string, unknown>[])[0]).not.toHaveProperty('completedAt')
    expect((args.lessons as Record<string, unknown>[])[0]).not.toHaveProperty('xp')
  })

  /**
   * Ключевая проверка безопасности: клиент не должен отправлять XP,
   * серию и dailyXp. Раньше они уходили в payload, и сервер их принимал —
   * достаточно было подменить значение, чтобы накрутить себе прогресс.
   */
  it('не отправляет XP, гемы, серию и dailyXp', async () => {
    handler = () => ({ data: remotePayload, error: null })
    const snapshot = {
      ...emptySnapshot(),
      xp: 50000000,
      streak: 9999,
      lastActiveDay: '2026-01-01',
      dailyXp: { '2026-01-01': 50000000 },
    }
    await cloud.pushProgress(snapshot)

    const payload = calls[0].args.payload as Record<string, unknown>
    expect(payload).not.toHaveProperty('xp')
    expect(payload).not.toHaveProperty('gems')
    expect(payload).not.toHaveProperty('streak')
    expect(payload).not.toHaveProperty('lastActiveDay')
    expect(payload).not.toHaveProperty('dailyXp')
    // А сердца и статистика слов — отправляются: их ведёт клиент.
    expect(payload).toHaveProperty('hearts')
    expect(payload).toHaveProperty('wordStats')
  })

  it('не падает на мусорных числах', async () => {
    handler = () => ({
      data: { xp: 'abc', gems: null, hearts: 'x', streak: {}, lessons: 'нет', wordStats: 5 },
      error: null,
    })
    expect(await cloud.fetchRemoteProgress(answers)).toBeNull()
  })
})

describe('cloud: сброс', () => {
  it('вызывает fn_reset_progress', async () => {
    handler = () => ({ data: null, error: null })
    expect(await cloud.resetRemoteProgress()).toBe(true)
    expect(calls[0].fn).toBe('fn_reset_progress')
  })

  it('сообщает об ошибке сброса', async () => {
    handler = () => ({ data: null, error: { message: 'нет прав' } })
    expect(await cloud.resetRemoteProgress()).toBe(false)
  })
})

it('передаёт расписание слова без потери шага и времени', async () => {
  const wordStats = {ger:{seen:5,errors:1,lastErrorAt:1000,schedule:{at:5000, step:3}}}
  handler = () => ({data:{wordStats,xp:0,lessons:[],hearts:20},error:null})
  const result = await cloud.pushProgress({...emptySnapshot(),wordStats})
  expect(calls[0].args.payload).toMatchObject({wordStats})
  expect(result?.wordStats).toEqual(wordStats)
})

it('сохраняет один ключ дедушки для обеих версий клиента и восстанавливает новый ID', async () => {
  const stat = { seen: 4, errors: 1, lastErrorAt: 123, schedule: { step: 2, at: 456 } }
  const material = { version: 'abc', words: ['khugshen_aba'] }
  const lesson = { lessonId: 'u4l1', score: 90, accuracy: 90, xp: 18, completedAt: 1, material }
  handler = (_, args) => ({ data: { xp: 18, ...(args.payload as object) }, error: null })
  const saved = await cloud.pushProgress({
    ...emptySnapshot(),
    lessons: { u4l1: lesson },
    wordStats: { khugshen_aba: stat },
  })
  expect(calls[0].args.payload).toMatchObject({
    lessons: [{ material: { words: ['ubgen_aba'] } }],
    wordStats: { ubgen_aba: stat },
  })
  expect(saved?.lessons.u4l1.material).toEqual(material)
  expect(saved?.wordStats).toEqual({ khugshen_aba: stat })
})

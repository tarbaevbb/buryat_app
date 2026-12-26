import { afterEach, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useSession } from '../store/sessionStore'
import {
  clearLessonSteps,
  flushLessonSteps,
  lessonStep,
  queueLessonStep,
  type LessonStep,
} from './lessonAnalytics'

vi.mock('./accountStorage', () => ({ account: { owner: 21, progress: 'learner' } }))

const initial: LessonStep = {
  attempt: crypto.randomUUID(),
  lesson: 'intro1',
  task: 'select:mendee_greet',
  position: 1,
  at: Date.now(),
  solved: false,
  wrong: false,
}
const client = (rpc: ReturnType<typeof vi.fn>) => ({ rpc }) as unknown as SupabaseClient

afterEach(async () => {
  await clearLessonSteps()
  useSession.getState().clear()
})

it('передаёт исход задания без текста вопроса, вариантов, ID пар и профиля', () => {
  const session = useSession.getState()
  session.start('intro1', [
    { kind: 'match', id: 'match:ger_nom_sai', pairs: [{ bxr: 'гэр', ru: 'дом', vocabId: 'ger' }] },
  ])
  session.submitWrong()
  session.submitCorrect([])
  expect(lessonStep(useSession.getState())).toEqual({
    lesson: 'intro1',
    task: 'match',
    position: 1,
    wrong: true,
    solved: true,
    attempt: useSession.getState().attemptId,
    at: expect.any(Number),
  })
  session.next()
  expect(lessonStep(useSession.getState())).toBeUndefined()
})

it('объединяет повторы шага, переживает обрыв и проверяет владельца', async () => {
  const rpc = vi.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValue({ error: null })
  const api = client(rpc)
  queueLessonStep(initial)
  const solved = { ...initial, solved: true, wrong: true }
  queueLessonStep(solved)
  await flushLessonSteps(api, 22)
  expect(rpc).not.toHaveBeenCalled()
  await flushLessonSteps(api, 21)
  await flushLessonSteps(api, 21)
  await flushLessonSteps(api, 21)
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(rpc).toHaveBeenLastCalledWith('record_lesson_steps', { p_steps: [solved] })
})

it('сохраняет ответ во время отправки и пропускает повреждённую запись', async () => {
  const solved = { ...initial, solved: true }
  localStorage.setItem('learner:steps', JSON.stringify({ bad: { raw: 'text' } }))
  const rpc = vi
    .fn()
    .mockImplementationOnce(async () => {
      queueLessonStep(solved)
      return { error: null }
    })
    .mockResolvedValue({ error: null })
  queueLessonStep(initial)
  await flushLessonSteps(client(rpc), 21)
  expect(rpc.mock.calls.map(([, args]) => args.p_steps)).toEqual([[initial], [solved]])
})

it('делит очередь на пакеты до 50 шагов и очищает неотправленные при сбросе', async () => {
  for (let i = 1; i <= 53; i++) queueLessonStep({ ...initial, position: i })
  const rpc = vi.fn().mockResolvedValueOnce({ error: null }).mockResolvedValue({ error: 'offline' })
  const api = client(rpc)
  await flushLessonSteps(api, 21)
  expect(rpc.mock.calls.map(([, args]) => args.p_steps.length)).toEqual([50, 3])
  await clearLessonSteps()
  await flushLessonSteps(api, 21)
  expect(rpc).toHaveBeenCalledTimes(2)
})

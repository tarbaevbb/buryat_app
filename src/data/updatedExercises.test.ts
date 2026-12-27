import { expect, it } from 'vitest'
import { course } from './course'
import { addWords, missingWords } from './courseUpdates'
import { completeUpdate, updatedLessons } from './updatedExercises'
import { emptySnapshot, mergeProgress } from '../lib/progress'

const legacy = (lessonId: string) => ({ lessonId, score: 90, accuracy: 85, xp: 18, completedAt: 42 })

it('предлагает только изменённые задания из завершённых уроков, включая старые записи без версии', () => {
  expect(updatedLessons(course, {})).toEqual([])
  const results = Object.fromEntries(course.lessons.map((l) => [l.id, legacy(l.id)]))
  const updates = updatedLessons(course, results)
  expect(updates.map((u) => u.lesson.id)).toEqual([...course.units[0].lessonIds, ...course.units[1].lessonIds])
  expect(updates.map((u) => u.tasks.length)).toEqual([3, 3, 3, 2, 4, 2, 5, 3, 3, 4, 4])
  expect(updates.flatMap((u) => u.newWords)).toEqual(['hain_daa', 'minii_nere_sendeme', 'ta_khen_nereteibta', 'ulen', 'uulen', 'boro', 'boroo'])
  const completed = { ...results } as Record<string, ReturnType<typeof completeUpdate>>
  for (const u of updates) {
    const id = u.lesson.id
    completed[id] = completeUpdate(u, results[id])
    expect(completed[id]).toMatchObject(results[id])
  }
  expect(updatedLessons(course, completed)).toEqual([])
  expect(missingWords(course, completed)).toEqual([])
})

it('новые слова и задания учитываются отдельно, полное прохождение закрывает обе версии', () => {
  const first = course.lessons[0]
  const old = legacy(first.id)
  const words = { ...old, material: addWords(first, old, ['hain_daa']) }
  expect(missingWords(course, { intro1: words })).toEqual([])
  expect(updatedLessons(course, { intro1: words })).toHaveLength(1)
  const current = { ...old, material: addWords(first, old) }
  expect(updatedLessons(course, { intro1: current })).toEqual([])
  expect(addWords(first, current, ['extra']).exerciseVersion).toBe(2)
})

it('старая копия с большим словарём не отменяет выполненную тренировку', () => {
  const old = legacy('intro1')
  const first = course.lessons[0]
  const newer = { ...emptySnapshot(), lessons: { intro1: { ...old, material: addWords(first, old) } } }
  const older = {
    ...emptySnapshot(),
    lessons: { intro1: { ...old, material: addWords(first, old, ['extra']) } },
  }
  for (const state of [mergeProgress(older, newer), mergeProgress(newer, older)]) {
    expect(state.lessons.intro1.material?.words).toContain('extra')
    expect(updatedLessons(course, state.lessons)).toEqual([])
  }
})

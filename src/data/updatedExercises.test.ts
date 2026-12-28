import { expect, it } from 'vitest'
import { course } from './course'
import legacyLessons from './legacyLessons.json'
import { addWords, missingWords } from './courseUpdates'
import { completeUpdate, updatedLessons } from './updatedExercises'
import { emptySnapshot, mergeProgress } from '../lib/progress'

const legacy = (lessonId: string) => ({ lessonId, score: 90, accuracy: 85, xp: 18, completedAt: 42 })

it('предлагает только изменённые задания из завершённых уроков, включая старые записи без версии', () => {
  expect(updatedLessons(course, {})).toEqual([])
  const lessonIds = Object.keys(legacyLessons)
  const results = Object.fromEntries(lessonIds.map((id) => [id, legacy(id)]))
  const updates = updatedLessons(course, results)
  expect(updates.map((u) => u.lesson.id)).toEqual(lessonIds)
  expect(updates.map((u) => u.tasks.length)).toEqual([
    3, 3, 3, 2, 4, 2,
    5, 3, 3, 4, 4,
    6, 3, 5, 7, 5,
    4, 6, 13, 5, 6,
    8, 7, 8, 8, 5,
    6, 8, 5, 8, 5,
  ])
  expect(updates.flatMap((u) => u.newWords)).toEqual([
    'hain_daa', 'minii_nere_sendeme', 'ta_khen_nereteibta', 'ulen', 'uulen', 'boro', 'boroo',
    'usergelder', 'munouder', 'today_question', 'tomorrow_question', 'time_three', 'time_seven',
    'self_zhargal', 'obog', 'omog', 'self_age_polite', 'year_on', 'year_zhel', 'self_age_32', 'self_age_45', 'self_ulan_ude', 'self_novosibirsk',
    'family_parents', 'family_relatives', 'family_maternal_grandpa', 'family_maternal_grandma', 'abagai', 'abzhaa', 'family_has_brother', 'family_has_sisters',
    'family_has_younger', 'family_children', 'family_children_q', 'family_daughter_q', 'family_brother_q',
    'family_three_children', 'family_daughter_age', 'family_brother_age', 'family_brother_name_q',
    'family_sister_name_q', 'family_brother_work_q', 'family_grandpa_job_q', 'family_brother_name',
    'family_sister_name', 'family_brother_work', 'family_grandpa_job',
    'food_plain_tea', 'food_hot_tea', 'food_drink_q', 'food_eat_q', 'food_thirst', 'food_cold_order',
    'food_buuza_order', 'food_knife', 'food_bitter', 'food_warm', 'food_cooking_q',
    'food_cook_together', 'food_like_cooking', 'food_dislike',
  ])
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

it('предлагает «Үглөөдэр» ученику, который остановился перед старым уроком о времени', () => {
  const previous = legacy('u2l3')
  const [update] = updatedLessons(course, { u2l3: previous })
  expect(update.newWords).toEqual(['usergelder', 'munouder', 'ugloo'])
  const result = completeUpdate(update, previous)
  expect(result).toMatchObject(previous)
  expect(missingWords(course, { u2l3: result })).toEqual([])
  expect(updatedLessons(course, { u2l3: result })).toEqual([])
})

it('учитывает перенос блюд, даже если пройден только первый урок о продуктах', () => {
  const previous = legacy('u5l1')
  const [update] = updatedLessons(course, { u5l1: previous })
  expect(update.newWords).toEqual(['buhler', 'sagaan_idehen'])
  const progress = { u5l1: completeUpdate(update, previous) }
  expect(missingWords(course, progress)).toEqual([])
  expect(updatedLessons(course, progress)).toEqual([])
})

it('после второй версии урока о возрасте добавляет только две новые карточки и сохраняет результат', () => {
  const lesson = course.lessons.find((l) => l.id === 'u3l3')!
  const words = lesson.newVocabIds.filter((id) => !['year_on', 'year_zhel'].includes(id))
  const old = { ...legacy(lesson.id), material: { version: 'previous', exerciseVersion: 2, words } }
  const [update] = updatedLessons(course, { u3l3: old })
  expect(update.newWords).toEqual(['year_on', 'year_zhel'])
  const result = completeUpdate(update, old)
  expect(result).toMatchObject({ ...legacy(lesson.id), material: { exerciseVersion: 3 } })
  expect(updatedLessons(course, { u3l3: result })).toEqual([])
})

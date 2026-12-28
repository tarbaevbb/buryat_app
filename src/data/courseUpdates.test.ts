import { expect, it } from 'vitest'
import { original, buildCourse } from './course'
import legacy from './legacyLessons.json'
import { addWords, materialFor, missingWords } from './courseUpdates'
import { courseImpact } from '../admin/courseImpact'
import { mergeProgress, emptySnapshot } from '../lib/progress'

const result = { lessonId: 'u3l1', score: 90, accuracy: 90, xp: 18, completedAt: 123 }
// Этот сценарий проверяет переход от пяти карточек версии 1 к восьми.
const baseline = structuredClone(original)
baseline.units.flatMap((u) => u.lessons).find((l) => l.id === result.lessonId)!.vocabIds = [...legacy.u3l1]
const old = buildCourse(baseline).lessons.find((l) => l.id === result.lessonId)!
it('для старой и версионной записи даёт только три добавленных слова из восьми', () => {
  expect(old.newVocabIds).toHaveLength(5)
  const updated = structuredClone(baseline)
  const lesson = updated.units.flatMap((u) => u.lessons).find((l) => l.id === old.id)!
  const extra = ['famili_mini', 'obogtoib', 'shii_khen_famili']
  lesson.vocabIds.push(...extra)
  const next = buildCourse(updated)
  const after = next.lessons.find((l) => l.id === old.id)!
  expect(materialFor(old).version).not.toBe(materialFor(after).version)
  for (const previous of [result, { ...result, material: materialFor(old) }]) {
    expect(missingWords(next, { u3l1: previous }).map((e) => e.word.id)).toEqual(extra)
    const partial = { ...previous, material: addWords(after, previous, extra.slice(0, 1)) }
    expect(missingWords(next, { u3l1: partial }).map((e) => e.word.id)).toEqual(extra.slice(1))
    const completed = { ...partial, material: addWords(after, partial, extra.slice(1)) }
    expect(missingWords(next, { u3l1: completed })).toEqual([])
    expect(completed.material.version).toBe(materialFor(after).version)
    const newer = { ...emptySnapshot(), lessons: { u3l1: completed } }
    const older = { ...emptySnapshot(), lessons: { u3l1: partial } }
    for (const merged of [mergeProgress(newer, older), mergeProgress(older, newer)])
      expect(merged.lessons.u3l1.material).toEqual(completed.material)
    expect(completed).toMatchObject(result)
  }
  expect(courseImpact(baseline, updated).join(' ')).toContain('отдельную тренировку')
})
it('правка перевода и написания не требует повторения, но редактор видит ID и смену порядка', () => {
  const changed = structuredClone(baseline)
  const word = changed.vocab.find((v) => v.id === old.newVocabIds[0])!
  word.bxr += '!'
  word.ru += '!'
  const lessons = changed.units.at(-1)!.lessons
  lessons.unshift(lessons.splice(1, 1)[0])
  const review = courseImpact(baseline, changed).join(' ')
  expect(review).toContain(word.id)
  expect(review).toContain('порядок открытия')
  expect(missingWords(buildCourse(changed), { u3l1: result })).toEqual([])
})
it('объединяет частичные результаты с двух устройств и не теряет статистику', () => {
  const a = {
    ...emptySnapshot(),
    xp: 18,
    streak: 4,
    lastActiveDay: '2026-12-26',
    lessons: { u3l1: { ...result, material: addWords(old, result, ['one']) } },
  }
  const b = {
    ...a,
    wordStats: { one: { seen: 2, errors: 1, lastErrorAt: 123 } },
    lessons: { u3l1: { ...result, material: addWords(old, result, ['two']) } },
  }
  const merged = mergeProgress(a, b)
  expect(merged.lessons.u3l1.material?.words).toEqual(
    expect.arrayContaining(['one', 'two', ...old.newVocabIds]),
  )
  expect(merged).toMatchObject({ wordStats: b.wordStats, xp: 18, streak: 4 })
})

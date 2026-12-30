import { afterEach, expect, it } from 'vitest'
import { original } from '../data/course'
import { clearPracticeResults, readPractice, savePractice } from '../features/practice/progress'
import { courseImpact } from './courseImpact'

afterEach(clearPracticeResults)

for (const group of ['grammar', 'workshops'] as const) {
  it.each(['explanation', 'prompt', 'answers', 'options', 'order'] as const)(
    group + ' · прогноз редактора совпадает с результатом ученика при изменении %s',
    (field) => {
      const before = original[group]![0]
      const draft = structuredClone(original)
      const after = draft[group]![0]
      const task = after.tasks.find((item) => item.kind === 'choice')!
      if (field === 'order') after.tasks.reverse()
      else if (field === 'answers') task.answers = [task.options!.find((o) => !task.answers.includes(o))!]
      else if (field === 'options') task.options!.reverse()
      else task[field] += ' Правка'
      savePractice(before, { marks: before.tasks.map(() => 'correct'), best: before.tasks.length })
      const reset = readPractice(after).best === null
      expect(reset).toBe(field !== 'explanation')
      expect(courseImpact(original, draft)).toEqual(reset ? [expect.stringContaining(after.title)] : [])
    },
  )
}

it('предупреждает об исчезновении задания из добровольной тренировки', () => {
  const draft = structuredClone(original)
  draft.units[0].lessons[0].sentenceIds = []
  expect(courseImpact(original, draft).join()).toContain('build:u3s1')
})

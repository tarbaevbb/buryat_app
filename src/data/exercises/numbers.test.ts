import { expect, it } from 'vitest'
import { validate } from '../../admin/validate'
import { course, original } from '../course'
import { choiceGroup } from './distractors'
import { generateExercises } from './generator'

const lessons = course.lessons.filter((l) => l.unitId === 'u2')

it('сохраняет фразы и ключи третьего раздела при повторном прохождении', () => {
  for (const lesson of lessons) {
    for (const id of lesson.vocabIds) {
      const word = course.vocab.get(id)!
      expect(word.explanation, id).toBeTruthy()
      expect(word.bxr).toMatch(/^[А-ЯЁҮӨҺ]/)
      expect(word.ru).toMatch(/^[А-ЯЁ]/)
    }
    for (const attempt of [0, 1, 2, 7]) {
      const tasks = generateExercises(lesson.id, 10, { attempt })
      const phrases = tasks.flatMap((t) => t.kind !== 'match' && t.sentenceId ? [t.sentenceId] : [])
      expect(phrases.sort()).toEqual([...lesson.sentenceIds].sort())
      for (const id of phrases) expect(course.sentences.get(id)?.explanation).toBeTruthy()
      for (const t of tasks) {
        if (t.kind !== 'build') continue
        if (t.gap) expect(t.gap.prompt.replace('___', t.gap.word)).toBe(t.answer)
        else expect(t.tokens).toEqual(expect.arrayContaining(t.answer.split(' ')))
      }
    }
  }
})

it('для каждого выбора даёт сопоставимые варианты и ровно один верный ответ', () => {
  for (const lesson of lessons) {
    const words = lesson.vocabIds.map((id) => course.vocab.get(id)!)
    for (const attempt of [0, 1, 2, 7]) {
      for (const t of generateExercises(lesson.id, 10, { attempt })) {
        if (t.kind === 'match') {
          expect(new Set(t.pairs.map((pair) => choiceGroup(course.vocab.get(pair.vocabId)!))).size).toBe(1)
        }
        if (t.kind !== 'select') continue
        if (t.context) expect(t.context.explanation).toBeTruthy()
        expect(t.options.filter((option) => t.acceptedAnswers?.includes(option))).toEqual([t.answer])
        if (t.sentenceId) {
          const sentence = course.sentences.get(t.sentenceId)!
          expect([...t.options].sort()).toEqual([sentence.ru, ...sentence.ruDistractors!].sort())
          continue
        }
        const group = choiceGroup(course.vocab.get(t.vocabId)!)
        expect(group).toBeTruthy()
        const choices = words.filter((v) => choiceGroup(v) === group).map((v) => t.promptLang === 'ru' ? v.bxr : v.ru)
        expect(choices).toEqual(expect.arrayContaining(t.options))
      }
    }
  }
})

it('связывает короткую стрелку с ответом на вопрос о времени', () => {
  const clocks = lessons.flatMap((l) => generateExercises(l.id).flatMap((t) =>
    t.kind === 'select' && t.context?.clockHour ? [[t.context.clockHour, t.answer]] : [],
  ))
  expect(clocks).toEqual([
    [8, 'Мүнөө найман саг.'],
    [3, 'Мүнөө гурбан саг.'],
    [7, 'Мүнөө долоон саг.'],
  ])
  for (const [lessonId, id, prompt] of [
    ['u2l4', 'build:u2s4', 'Мүнөө ___ саг.'],
    ['u2l5', 'build:u2_twenty_four', 'Хорин ___ саг'],
  ]) {
    const task = generateExercises(lessonId).find((t) => t.id === id)
    expect(task).toMatchObject({ kind: 'build', gap: { prompt } })
  }
  const data = structuredClone(original)
  const scene = data.units[2].lessons[3].scenes!.find((s) => s.clockHour)!
  scene.acceptedCount = 2
  expect(validate(data).join()).toContain('для циферблата нужен один правильный ответ')
  scene.clockHour = 13
  expect(validate(data).length).toBeGreaterThan(0)
})

it('проверяет числа 17–19 без новых карточек и сохраняет задания при повторе', () => {
  expect(lessons[0].newVocabIds).toHaveLength(15)
  expect(course.vocab.get('arba')?.usageExamples?.map((row) => row.bxr)).toEqual([
    'Арбан зургаа', 'Арбан зургаан', 'Арбан зургаан саг',
  ])
  for (const attempt of [0, 1, 2, 7]) {
    const tasks = generateExercises('u2l1', 10, { attempt })
    expect(tasks.find((t) => t.id === 'build:u2_seventeen')).toMatchObject({
      answer: 'Арбан долоон', relatedVocabIds: ['arba', 'dolo'],
    })
    expect(tasks.find((t) => t.id === 'sentence-select:u2_eighteen')).toMatchObject({
      prompt: 'Арбан найман', answer: '18', relatedVocabIds: ['arba', 'naima'],
      options: expect.arrayContaining(['16', '17', '18', '19']),
    })
    const review = generateExercises('u2l5', 10, { attempt })
    expect(review.find((t) => t.id === 'build:u2_nineteen')).toMatchObject({
      answer: 'Арбан юһэн', gap: { prompt: 'Арбан ___', word: 'юһэн' },
    })
  }
})

it('редактор не допускает совпадения неправильного варианта с ключом', () => {
  const data = structuredClone(original)
  const item = data.sentences.find((t) => t.id === 'u2_eighteen')!
  item.ruDistractors = ['16', ' 18 ']
  expect(validate(data).join()).toContain('u2_eighteen: повторяется 18')
})

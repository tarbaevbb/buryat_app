import { expect, it } from 'vitest'
import { course } from '../course'
import { choiceGroup } from './distractors'
import { generateExercises } from './generator'

const lessons = course.lessons.filter((lesson) => lesson.unitId === 'u3')

it('для рассказа о себе даёт проверенные карточки с пояснениями и сохраняет ключи при повторении', () => {
  expect(lessons.map((l) => l.newVocabIds.length)).toEqual([6, 6, 7, 7, 0])
  for (const lesson of lessons) {
    const words = lesson.vocabIds.map((id) => course.vocab.get(id)!)
    for (const word of words) {
      expect(word.needsReview).toBeFalsy()
      expect(word.explanation, word.id).toBeTruthy()
      expect(word.bxr).toMatch(/^[А-ЯЁҮӨҺ]/)
      expect(word.ru).toMatch(/^[А-ЯЁ]/)
    }
    for (const attempt of [0, 1, 2, 7]) {
      const tasks = generateExercises(lesson.id, 10, { attempt })
      const builds = tasks.filter((t) => t.kind === 'build')
      expect(builds.map((t) => t.sentenceId).sort()).toEqual([...lesson.sentenceIds].sort())
      for (const t of builds) {
        const sentence = course.sentences.get(t.sentenceId)!
        expect(sentence.explanation).toBeTruthy()
        if (t.gap) {
          expect(t.gap.prompt.replace('___', t.gap.word)).toBe(t.answer)
          continue
        }
        const group = choiceGroup(sentence)
        expect(group).toBeTruthy()
        const pool = words.filter((w) => choiceGroup(w) === group).flatMap((w) => w.bxr.split(' '))
        expect(t.tokens).toEqual(expect.arrayContaining(t.answer.split(' ')))
        expect(pool).toEqual(expect.arrayContaining(t.tokens))
      }
      for (const t of tasks) {
        if (t.kind !== 'select') continue
        expect(t.options.filter((v) => t.acceptedAnswers?.includes(v))).toEqual([t.answer])
        if (t.context) expect(t.context.explanation).toBeTruthy()
      }
    }
  }
})

it('отличает родной город от города отправления даже при двух городах в условии', () => {
  const scenes = generateExercises('u3l4').filter((t) => t.kind === 'select' && t.context)
  for (const [partner, answer] of [
    ['Та хаанахибта?', 'Би Улаан-Үдынби.'],
    ['Та хаанаһаа ерээбта?', 'Би Новосибирскһээ ерээб.'],
  ]) {
    expect(scenes).toContainEqual(expect.objectContaining({
      context: expect.objectContaining({ partner }),
      answer,
      options: expect.arrayContaining(['Би Улаан-Үдынби.', 'Би Новосибирскһээ ерээб.']),
    }))
  }
})

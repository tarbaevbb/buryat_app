import { describe, expect, it } from 'vitest'
import { course, getLesson } from '../../data/course'
import { normalize } from '../../lib/normalize'
import { examQuestions, isCorrectAnswer, medal, practicePool, practiceQuestions, topics, type Topic } from './questions'

describe('Экзамены разделов', () => {
  it.each(course.units)('12 разных вопросов из пройденных тем · $title', (unit) => {
    for (let seed = 0; seed < 20; seed++) {
      const tasks = examQuestions(unit, seed)
      expect(tasks).toHaveLength(12)
      expect(new Set(tasks.map((t) => t.word.id)).size).toBe(12)
      expect(new Set(tasks.map((t) => t.lessonId)).size).toBeGreaterThanOrEqual(4)
      for (const task of tasks) {
        expect(task.options).toContain(task.answer)
        expect(task.options!.length).toBeGreaterThanOrEqual(3)
        expect(new Set(task.options!.map(normalize)).size).toBe(task.options!.length)
        expect(getLesson(task.lessonId)?.vocabIds).toContain(task.word.id)
        expect(unit.lessonIds).toContain(task.lessonId)
        expect(task.word.needsReview).toBeFalsy()
      }
    }
  })
  it('назначает медали по порогам', () => {
    expect(medal(69)).toBe('')
    expect(medal(70)).toContain('Бронза')
    expect(medal(85)).toContain('Серебро')
    expect(medal(100)).toContain('Золото')
  })
})
describe('Специальные упражнения', () => {
  it('принимает обе формы со значением «семья» при вводе', () => {
    const pool = practicePool('typing', () => 0)
    expect(pool).toContainEqual(expect.objectContaining({ prompt: 'Родственники', answer: 'Түрэлхид' }))
    const task = pool.find((q) => q.prompt === 'Семья')!
    expect(isCorrectAnswer(task, 'бүлэ')).toBe(true)
    expect(isCorrectAnswer(task, 'Гэр бүлэ')).toBe(true)
    expect(isCorrectAnswer(task, 'гэр')).toBe(false)
  })
  it.each(Object.keys(topics) as Topic[])('%s берёт только формы из курса', (topic) => {
    for (let seed = 0; seed < 10; seed++) {
      const tasks = practiceQuestions(topic, seed)
      expect(tasks).toHaveLength(6)
      expect(new Set(tasks.map((q) => q.word.id)).size).toBe(tasks.length)
      for (const task of tasks) {
        expect(task.word.needsReview).toBeFalsy()
        if (topic === 'typing') {
          expect(task.answer).toBe(task.word.bxr)
          expect(task.answer).toMatch(/[үөһ]/i)
        } else {
          expect(task.options).toContain(task.answer)
          expect(task.prompt.replace('___', task.answer).toLowerCase()).toBe(task.word.bxr.toLowerCase())
        }
      }
      if (topic === 'letters') expect(new Set(tasks.map((t) => t.answer))).toEqual(new Set(['ү', 'ө', 'һ']))
      if (topic === 'length') expect(new Set(tasks.map((t) => t.answer.length))).toEqual(new Set([1, 2]))
    }
  })
})

it('принимает обе формы благодарности при переводе на бурятский на экзамене', () => {
  const task = Array.from({ length: 20 }, (_, seed) => examQuestions(course.units[0], seed))
    .flat().find((q) => q.prompt === 'Спасибо')!
  expect(task.options).toEqual(expect.arrayContaining(['Баярлаа', 'Һайн даа']))
  expect(isCorrectAnswer(task, 'Баярлаа!')).toBe(true)
  expect(isCorrectAnswer(task, 'һайн даа!')).toBe(true)
  expect(isCorrectAnswer(task, 'Баяртай!')).toBe(false)
})

it('принимает оба перевода «Завтра» и уточняет форму числа', () => {
  const pool = practicePool('typing', () => 0)
  const tomorrow = pool.find((q) => q.prompt === 'Завтра')!
  expect(isCorrectAnswer(tomorrow, 'ҮГЛӨӨ')).toBe(true)
  expect(isCorrectAnswer(tomorrow, 'үглөөдэр')).toBe(true)
  expect(isCorrectAnswer(tomorrow, 'Мүнөөдэр')).toBe(false)
  for (const prompt of ['Четыре', 'Девять', 'Сорок']) {
    expect(pool.find((q) => q.prompt === prompt)?.hint).toContain('полную форму')
  }
})

it('проверяет последнюю гласную в Боро и Бороо и не предлагает краткую ө', () => {
  const pool = practicePool('length', () => 0)
  expect(pool.filter((q) => q.prompt === 'Бор___').map((q) => q.answer).sort()).toEqual(['о', 'оо'])
  expect(pool.some((q) => q.options?.includes('ө'))).toBe(false)
  expect(practicePool('letters', () => 0).some((q) => q.word.bxr === 'Мүнөө')).toBe(true)
})

it('читает альтернативы со словарной карточки независимо от ID и предложений', () => {
  const copy = structuredClone(course)
  copy.sentences.clear()
  const word = copy.vocab.get('ugloo')!
  word.id = 'tomorrow'
  copy.vocab.delete('ugloo')
  copy.vocab.set(word.id, word)
  const lesson = copy.lessons.find((l) => l.newVocabIds.includes('ugloo'))!
  lesson.newVocabIds = [word.id]
  const task = () => practicePool('typing', () => 0, copy).find((q) => q.word.id === word.id)!
  expect(isCorrectAnswer(task(), 'үглөө!')).toBe(true)
  expect(isCorrectAnswer(task(), 'углоо')).toBe(false)
  delete word.typingAlternatives
  expect(isCorrectAnswer(task(), 'үглөө')).toBe(false)
})

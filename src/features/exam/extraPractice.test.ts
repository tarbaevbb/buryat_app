import { it, expect } from 'vitest'
import { course } from '../../data/course'
import { extraQuestions } from './extraPractice'

it('показывает разные картинки и восстанавливает целое слово в предложении из курса', () => {
  for (const topic of ['pictures', 'missing'] as const) {
    for (let seed = 0; seed < 10; seed++) {
      const tasks = extraQuestions(topic, seed)
      expect(tasks).toHaveLength(6)
      for (const q of tasks) {
        expect(q.options).toContain(q.answer)
        expect(new Set(q.options).size).toBe(q.options!.length)
        if (topic === 'missing') {
          expect(q.prompt.replace('___', q.answer).toLowerCase()).toBe(q.word.bxr.toLowerCase())
          expect(q.prompt).toMatch(/(^|\s)___([ ,.!?]|$)/)
        }
      }
    }
  }
})
it('берёт только подходящие записи слов и предложений без подсказки в тексте', () => {
  const copy = structuredClone(course)
  const file = 'local/12345678-1234-1234-1234-123456789abc.wav'
  for (const item of [...copy.vocab.values(), ...copy.sentences.values()]) delete item.recording
  expect(extraQuestions('listening', 1, copy)).toEqual([])
  for (const item of [copy.vocab.get('sai')!, copy.sentences.get('u1s1')!])
    item.recording = { file, text: item.bxr }
  copy.vocab.get('ger')!.recording = { file, text: 'outdated' }
  copy.vocab.get('morin')!.recording = { file, text: 'морин' }
  copy.vocab.get('morin')!.needsReview = true
  const questions = extraQuestions('listening', 1, copy)
  expect(questions.map((q) => q.word.id).sort()).toEqual(['sai', 'u1s1'])
  for (const question of questions) {
    expect(question.prompt).toBe('')
    expect(question.options).toContain(question.word.ru)
  }
})

it('берёт картинки новых слов из данных и не показывает картинку заменённого слова', () => {
  const copy = structuredClone(course)
  for (const word of copy.vocab.values()) {
    if (!['nom', 'ger', 'noho'].includes(word.id)) delete word.picture
  }
  const word = copy.vocab.get('nom')!
  word.picture = { text: word.bxr, emoji: '📚' }
  expect(extraQuestions('pictures', 1, copy).find((q) => q.word.id === 'nom')?.answer).toBe('📚')
  word.bxr = 'Сай'
  expect(extraQuestions('pictures', 1, copy)).toEqual([])
})

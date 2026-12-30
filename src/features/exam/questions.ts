import { course } from '../../data/course'
import { spellingMasks } from '../../data/exercises/spelling'
import type { Unit, VocabItem } from '../../data/types'
import { buildReverseSelect, buildSelect } from '../../data/exercises/select'
import { normalize } from '../../lib/normalize'
import { makeRng, shuffle } from '../../lib/rng'

export interface Question {
  word: VocabItem
  sentence?: boolean
  lessonId: string
  prompt: string
  hint?: string
  options?: string[]
  answer: string
  alternatives?: string[]
}

export function isCorrectAnswer(question: Question, input: string): boolean {
  const value = normalize(input)
  return normalize(question.answer) === value ||
    (question.alternatives ?? []).some((answer) => normalize(answer) === value)
}

export function medal(percent: number) {
  if (percent === 100) return '🥇 Золото'
  if (percent >= 85) return '🥈 Серебро'
  if (percent >= 70) return '🥉 Бронза'
  return ''
}

function available(ids: string[]) {
  return ids
    .map((id) => course.vocab.get(id))
    .filter((v): v is VocabItem => !!v && !v.needsReview && v.pos !== 'sound' && v.pos !== 'letter')
}

/** Берём по одному слову из каждой темы за круг, чтобы большой урок не вытеснил маленькие. */
export function examQuestions(unit: Unit, seed: number): Question[] {
  const rng = makeRng(seed)
  const lessons = course.lessons.filter((l) => l.unitId === unit.id && l.kind !== 'review')
  const pool = available([...new Set(lessons.flatMap((l) => l.vocabIds))])
  const groups = shuffle(lessons, rng).map((lesson) => ({
    lesson,
    words: shuffle(available(lesson.vocabIds), rng),
  }))
  const questions: Question[] = []
  const seen = new Set<string>()
  while (questions.length < 12 && groups.some((g) => g.words.length)) {
    for (const { lesson, words } of groups) {
      if (questions.length === 12) break
      while (words.length) {
        const word = words.pop()!
        if (seen.has(normalize(word.bxr)) || seen.has(normalize(word.ru))) continue
        const select = questions.length % 2 ? buildReverseSelect : buildSelect
        const task = select(rng, word, pool)
        if (!task) continue
        questions.push({
          word,
          lessonId: lesson.id,
          prompt: task.prompt,
          options: task.options,
          answer: task.answer,
          alternatives: task.acceptedAnswers?.slice(1),
        })
        seen.add(normalize(word.bxr))
        seen.add(normalize(word.ru))
        break
      }
    }
  }
  return shuffle(questions, rng)
}

export const topics = {
  letters: 'Буквы Ү, Ө, Һ',
  length: 'Долгие и краткие гласные',
  harmony: 'Гармония гласных',
  endings: 'Окончания в репликах',
  typing: 'Ввод с клавиатуры',
}

export type Topic = keyof typeof topics

// Проверяем написание по курсу. Не образуем новые формы по предполагаемым правилам.
const gaps = {
  letters: { pattern: /[үөһ]/i, choices: ['ү', 'ө', 'һ'] },
  length: { pattern: /[аоэүу](?!й)/i, choices: [] },
  harmony: { pattern: /т[аоэ]й/i, choices: ['тай', 'той', 'тэй'] },
  endings: { pattern: /б(ши|та)?(?=[.?!]*$)/i, choices: ['б', 'бши', 'бта'] },
}

export function practicePool(topic: Topic, rng: () => number): Question[] {
  const questions: Question[] = []
  const words = available(course.lessons.flatMap((l) => l.newVocabIds))
  for (const word of shuffle(words, rng)) {
    const lessonId = course.lessons.find((l) => l.newVocabIds.includes(word.id))!.id
    if (topic === 'typing') {
      if (/^[а-яёүөһ]{2,10}$/i.test(word.bxr) && /[үөһ]/i.test(word.bxr)) {
        // Подсказка «семья» допускает и одно слово, и выражение «гэр бүлэ».
        const alternatives = words
          .filter((other) => other.id !== word.id && normalize(other.ru) === normalize(word.ru))
          .map((other) => other.bxr)
        const tomorrow = course.sentences.get('u2_tomorrow')
        if (word.id === 'ugloo' && tomorrow?.gapWord === word.bxr) {
          alternatives.push(...(tomorrow.gapAlternatives ?? []))
        }
        const hint = word.pos === 'num' ? 'Напишите полную форму числа вне счётного ряда.' : undefined
        questions.push({ word, lessonId, prompt: word.ru, hint, answer: word.bxr, alternatives })
      }
      continue
    }
    const { pattern, choices } = gaps[topic]
    // Для долготы выбираем слова и с одиночными, и с двойными гласными.
    // У «өө» нет краткой пары. Эти слова остаются в тренировке букв.
    if (topic === 'length' && !/^[а-яёүһ]+$/i.test(word.bxr)) continue
    const doubled = topic === 'length' && /([аоэүу])\1/i.exec(word.bxr)
    const special = topic === 'letters' && /ө/i.exec(word.bxr)
    const match = doubled || special || pattern.exec(word.bxr)
    if (!match) continue
    const answer = match[0].toLowerCase()
    const options = topic === 'length' ? [answer[0], answer[0].repeat(2)] : choices
    questions.push({
      word,
      lessonId,
      prompt: (topic === 'length' ? spellingMasks(word.bxr).get(answer) : undefined) ??
        word.bxr.slice(0, match.index) + '___' + word.bxr.slice(match.index + match[0].length),
      hint: word.ru,
      options,
      answer,
    })
  }

  return questions
}

export function practiceQuestions(topic: Topic, seed: number): Question[] {
  const rng = makeRng(seed)
  const questions = practicePool(topic, rng)
  // Чередуем разные ответы, чтобы, например, тренировка букв не состояла из одних Ү.
  const buckets = new Map<string, Question[]>()
  for (const q of questions) {
    const key = topic === 'length' ? String(q.answer.length) : q.answer
    const bucket = buckets.get(key) ?? []
    bucket.push(q)
    buckets.set(key, bucket)
  }
  const batch: Question[] = []
  while (batch.length < Math.min(6, questions.length)) {
    for (const bucket of buckets.values()) {
      const next = bucket.pop()
      if (next) batch.push(next)
      if (batch.length === 6) break
    }
  }
  return shuffle(batch, rng)
}

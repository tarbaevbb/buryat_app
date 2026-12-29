import { course } from '../../data/course'
import type { Course, VocabItem } from '../../data/types'
import { buildSelect } from '../../data/exercises/select'
import { normalize } from '../../lib/normalize'
import { recordingUrl } from '../../lib/recording'
import { makeRng, shuffle } from '../../lib/rng'
import type { Question } from './questions'

export const extraTopics = {
  pictures: 'Слова в картинках',
  missing: 'Пропущенное слово',
  listening: 'Аудирование',
}
export type ExtraTopic = keyof typeof extraTopics

// Match the spelling as well as the ID so a replaced entry never gets the old picture.
const illustrations: Record<string, [string, string]> = {
  noho: ['нохой', '🐕'],
  morin: ['морин', '🐎'],
  ger: ['гэр', '🏠'],
  nom: ['ном', '📖'],
  naran: ['наран', '☀️'],
  modon: ['модон', '🌳'],
  sai: ['сай', '🍵'],
  usun: ['уһан', '💧'],
  huen: ['һүн', '🥛'],
  talha: ['хилээмэн', '🍞'],
  zagahan: ['загаһан', '🐟'],
  dabsan: ['дабһан', '🧂'],
  halbaga: ['халбага', '🥄'],
  uden: ['үүдэн', '🚪'],
  sonho: ['сонхо', '🪟'],
  oron: ['орон', '🛏️'],
  ulaan: ['улаан', '🔴'],
  shara: ['шара', '🟡'],
  nogoon: ['ногоон', '🟢'],
  khara: ['хара', '⚫'],
  sagaan: ['сагаан', '⚪'],
}

export function extraQuestions(topic: ExtraTopic, seed: number, source: Course = course): Question[] {
  const rng = makeRng(seed)
  const words = source.lessons.flatMap((lesson) =>
    lesson.newVocabIds.flatMap((id) => {
      const word = source.vocab.get(id)
      return word && !word.needsReview ? [{ word, lessonId: lesson.id, sentence: false }] : []
    }),
  )
  const items = new Map(words.map((entry) => [normalize(entry.word.bxr), entry.word]))
  const sentences = [...source.sentences.values()].flatMap((item) => {
    const lesson = source.lessons.find((l) => l.sentenceIds.includes(item.id))
    const word: VocabItem = { ...item, pos: 'phrase' }
    return !lesson || item.needsReview ? [] : [{ word, lessonId: lesson.id, sentence: true }]
  })

  function options(answer: string, pool: string[]) {
    const wrong = shuffle(
      [...new Set(pool)].filter((x) => normalize(x) !== normalize(answer)),
      rng,
    ).slice(0, 3)
    return shuffle([answer, ...wrong], rng)
  }
  if (topic === 'pictures') {
    const illustrated = words.flatMap((entry) => {
      const pair = illustrations[entry.word.id]
      return pair && pair[0] === entry.word.bxr.toLowerCase() ? [{ ...entry, answer: pair[1] }] : []
    })
    if (illustrated.length < 3) return []
    return shuffle(illustrated, rng)
      .slice(0, 6)
      .map((entry) => ({
        ...entry,
        prompt: entry.word.bxr,
        options: options(
          entry.answer,
          illustrated.map((q) => q.answer),
        ),
      }))
  }

  const questions: Question[] = []
  if (topic === 'missing') {
    for (const entry of shuffle(sentences, rng)) {
      const { bxr, ru } = entry.word
      const tokens = Array.from(bxr.matchAll(/[а-яёүөһ]+(?:-[а-яёүөһ]+)*/gi))
      if (tokens.length < 2) continue
      const token = shuffle(tokens, rng).find((t) => items.has(normalize(t[0])))
      if (!token) continue
      const target = items.get(normalize(token[0]))!
      const pool = words
        .filter((w) => w.word.pos === target.pos && /^[а-яёүөһ]+$/i.test(w.word.bxr))
        .map((w) => w.word.bxr.toLowerCase())
      const answer = token[0].toLowerCase()
      const choices = options(answer, pool)
      if (choices.length < 3) continue
      questions.push({
        ...entry,
        prompt: bxr.slice(0, token.index) + '___' + bxr.slice(token.index + token[0].length),
        hint: ru,
        answer,
        options: choices,
      })
      if (questions.length === 6) break
    }
  } else {
    const used = new Set<string>()
    for (const entry of shuffle([...words, ...sentences], rng)) {
      const { word } = entry
      const clip = word.recording
      if (!clip || clip.text !== word.bxr || !recordingUrl(clip.file) || used.has(normalize(word.bxr)))
        continue
      const pool = entry.sentence ? sentences : words
      const task = buildSelect(
        rng,
        word,
        pool.filter((q) => normalize(q.word.bxr) !== normalize(word.bxr)).map((q) => q.word),
      )
      if (!task) continue
      questions.push({ ...entry, prompt: '', answer: task.answer, options: task.options })
      used.add(normalize(word.bxr))
      if (questions.length === 6) break
    }
  }
  return questions
}

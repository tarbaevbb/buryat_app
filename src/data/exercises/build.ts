import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { BuildExercise, VocabItem, SentenceItem } from '../types'
import { segmentSentence } from './segment'

/** Добавляет к уже знакомым смысловым блокам несколько изученных слов. */
function buildTiles(chunks: string[], rng: () => number, extraPool: string[]): string[] {
  const target = Math.min(Math.max(chunks.length + 2, 5), 8)
  const distractors: string[] = []
  const answerKeys = new Set(chunks.flatMap((chunk) => normalize(chunk).split(' ')))
  const candidates = shuffle(
    extraPool.filter((w) => !answerKeys.has(normalize(w)) && normalize(w).split(' ').length === 1),
    rng,
  )
  for (const c of candidates) {
    if (chunks.length + distractors.length >= target) break
    if (!distractors.includes(c)) distractors.push(c)
  }
  return shuffle([...chunks, ...distractors], rng)
}

export function buildSentenceTask(
  rng: () => number,
  sentence: SentenceItem | undefined,
  knownVocab: VocabItem[],
): BuildExercise | null {
  if (!sentence || sentence.needsReview) return null
  // Сначала строгая сегментация: вся фраза из изученных блоков.
  // Если не выходит — разрешаем одно незнакомое слово готовой плиткой:
  // ученик не выводит его сам, но собирает порядок. Полностью собирать
  // фразу из одних незнакомых плиток смысла нет.
  let segmentation = segmentSentence(sentence.bxr, knownVocab, 0)
  if (!segmentation) segmentation = segmentSentence(sentence.bxr, knownVocab, 1)
  if (!segmentation || segmentation.chunks.length < 2) {
    // Фраза изучается целиком («Үглөөнэй мэндэ!» — одна карточка): собирать
    // по блокам нечего. Если слов немного, даём их готовыми плитками —
    // это тренирует порядок слов, а не догадку.
    const words = sentence.bxr.split(/\s+/).filter(Boolean)
    if (words.length < 2 || words.length > 4) return null
    const extraPool = knownVocab.filter((v) => v.pos !== 'sound' && v.pos !== 'letter').map((v) => v.bxr)
    return {
      kind: 'build',
      id: `build:${sentence.id}`,
      promptLang: 'ru',
      prompt: sentence.ru,
      answer: sentence.bxr,
      tokens: buildTiles(words, rng, extraPool),
      sentenceId: sentence.id,
      // Фраза изучается целиком: отдельных слов словаря здесь нет.
      relatedVocabIds: [],
    }
  }
  const extraPool = knownVocab.filter((v) => v.pos !== 'sound' && v.pos !== 'letter').map((v) => v.bxr)

  return {
    kind: 'build',
    id: `build:${sentence.id}`,
    promptLang: 'ru',
    prompt: sentence.ru,
    answer: sentence.bxr,
    tokens: buildTiles(segmentation.chunks, rng, extraPool),
    sentenceId: sentence.id,
    relatedVocabIds: segmentation.vocabIds,
  }
}

import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { BuildExercise, VocabItem, SentenceItem } from '../types'
import { choiceGroup } from './distractors'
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

export function gapPrompt(bxr: string, word: string) {
  const parts = bxr.split(/([а-яёүөһ]+)/gi)
  const i = parts.indexOf(word)
  if (parts.length < 5 || i < 0 || i !== parts.lastIndexOf(word)) return
  parts[i] = '___'
  return parts.join('')
}

export function buildSentenceTask(
  rng: () => number,
  sentence: SentenceItem | undefined,
  knownVocab: VocabItem[],
): BuildExercise | null {
  if (!sentence || sentence.needsReview) return null
  const segmentation = segmentSentence(sentence.bxr, knownVocab)
  if (sentence.gapWord) {
    const prompt = gapPrompt(sentence.bxr, sentence.gapWord)
    // В подсказке допустимы формы из учебника («Нэгэ, ___, гурба»).
    // Если фраза не разбирается целиком, проверяем только знакомое слово в пропуске.
    const target = segmentation ?? segmentSentence(sentence.gapWord, knownVocab)
    // Падежную форму можно повторить и с другим числом, чем в таблице.
    const gapWord = sentence.gapWord
    const example = !target && knownVocab.find((v) =>
      !v.needsReview && v.usageExamples?.some((row) =>
        row.bxr === sentence.bxr || (row.grammaticalCase && row.bxr.split(/\s+/).includes(gapWord)),
      ),
    )
    const relatedVocabIds = target?.vocabIds ?? (example ? [example.id] : undefined)
    if (!prompt || !relatedVocabIds) return null
    return {
      kind: 'build',
      id: 'build:' + sentence.id,
      promptLang: 'ru',
      prompt: sentence.ru,
      answer: sentence.bxr,
      gap: { prompt, word: sentence.gapWord },
      tokens: sentence.bxr.split(/\s+/),
      sentenceId: sentence.id,
      relatedVocabIds,
    }
  }
  if (!segmentation) return null
  // Для составного числа даём другие единицы и десятки в том же регистре, что и в ответе.
  const group = choiceGroup(sentence)
  const extraPool = sentence.tags.includes('number')
    ? knownVocab.flatMap((v) => {
        if (v.tags.includes('num1_10') && v.id !== 'arba') return [v.bxr.toLowerCase()]
        if (v.tags.includes('num10_100') || v.id === 'arba') return [v.bxr]
        return []
      })
    : group
      ? knownVocab.filter((v) => !v.needsReview && v.tags.includes(group)).flatMap((v) => v.bxr.split(/\s+/))
      : knownVocab.filter((v) => v.pos !== 'sound' && v.pos !== 'letter').map((v) => v.bxr)
  if (segmentation.chunks.length < 2) {
    // Фраза изучается целиком («Үглөөнэй мэндэ!» — одна карточка): собирать
    // по блокам нечего. Если слов немного, даём их готовыми плитками —
    // это тренирует порядок слов, а не догадку.
    const words = sentence.bxr.split(/\s+/).filter(Boolean)
    if (words.length < 2 || words.length > 4) return null
    return {
      kind: 'build',
      id: `build:${sentence.id}`,
      promptLang: 'ru',
      prompt: sentence.ru,
      answer: sentence.bxr,
      tokens: buildTiles(words, rng, extraPool),
      sentenceId: sentence.id,
      relatedVocabIds: segmentation.vocabIds,
    }
  }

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

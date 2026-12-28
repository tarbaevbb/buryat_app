import { normalize } from '../../lib/normalize'
import type { VocabItem } from '../types'

interface SentenceSegmentation {
  chunks: string[]
  vocabIds: string[]
}

/** Собираем фразу только из знакомых слов и устойчивых выражений. */
export function segmentSentence(sentence: string, knownVocab: VocabItem[]): SentenceSegmentation | null {
  const surface = sentence.split(/\s+/).filter(Boolean)
  const words = surface.map((word) => normalize(word))
  const entries = knownVocab
    .filter((v) => !v.needsReview && v.pos !== 'sound' && v.pos !== 'letter')
    .map((v) => ({ id: v.id, words: v.bxr.split(/\s+/).map(normalize) }))
    .filter((entry) => entry.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length)
  const memo = new Map<number, SentenceSegmentation | null>()

  const visit = (index: number): SentenceSegmentation | null => {
    if (index === words.length) return { chunks: [], vocabIds: [] }
    if (memo.has(index)) return memo.get(index) ?? null

    // Сначала пробуем знакомые слова и устойчивые выражения — от длинных к коротким.
    for (const entry of entries) {
      if (!entry.words.every((word, offset) => words[index + offset] === word)) continue
      const rest = visit(index + entry.words.length)
      if (!rest) continue
      const result = {
        chunks: [surface.slice(index, index + entry.words.length).join(' '), ...rest.chunks],
        vocabIds: [entry.id, ...rest.vocabIds],
      }
      memo.set(index, result)
      return result
    }

    memo.set(index, null)
    return null
  }

  const result = visit(0)
  if (!result) return null
  return { ...result, vocabIds: [...new Set(result.vocabIds)] }
}

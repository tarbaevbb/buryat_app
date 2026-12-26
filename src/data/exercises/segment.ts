import { normalize } from '../../lib/normalize'
import type { VocabItem } from '../types'

interface SentenceSegmentation {
  chunks: string[]
  vocabIds: string[]
}

/**
 * Сегментирует фразу на смысловые блоки.
 *
 * `unknownBudget` — сколько блоков разрешено взять «как есть», если слова
 * нет в словаре. Такая плитка даётся готовой: ученик не выводит её сам,
 * но собирает порядок фразы. Без бюджета (0) функция строгая — возвращает
 * `null`, если фраза содержит незнакомые формы.
 */
export function segmentSentence(
  sentence: string,
  knownVocab: VocabItem[],
  unknownBudget = 0,
): SentenceSegmentation | null {
  const surface = sentence.split(/\s+/).filter(Boolean)
  const words = surface.map((word) => normalize(word))
  const entries = knownVocab
    .filter((v) => !v.needsReview && v.pos !== 'sound' && v.pos !== 'letter')
    .map((v) => ({ id: v.id, words: normalize(v.bxr).split(' ') }))
    .filter((entry) => entry.words.length > 0)
    .sort((a, b) => b.words.length - a.words.length)
  const memo = new Map<string, SentenceSegmentation | null>()

  const visit = (index: number, budget: number): SentenceSegmentation | null => {
    if (index === words.length) return { chunks: [], vocabIds: [] }
    const key = `${index}:${budget}`
    if (memo.has(key)) return memo.get(key) ?? null

    // Сначала пробуем знакомые слова и устойчивые выражения — от длинных к коротким.
    for (const entry of entries) {
      if (!entry.words.every((word, offset) => words[index + offset] === word)) continue
      const rest = visit(index + entry.words.length, budget)
      if (!rest) continue
      const result = {
        chunks: [surface.slice(index, index + entry.words.length).join(' '), ...rest.chunks],
        vocabIds: [entry.id, ...rest.vocabIds],
      }
      memo.set(key, result)
      return result
    }

    // Незнакомое слово: берём как готовую плитку, если бюджет позволяет.
    if (budget > 0) {
      const rest = visit(index + 1, budget - 1)
      if (rest) {
        const result = { chunks: [surface[index], ...rest.chunks], vocabIds: rest.vocabIds }
        memo.set(key, result)
        return result
      }
    }

    memo.set(key, null)
    return null
  }

  const result = visit(0, unknownBudget)
  if (!result) return null
  return { ...result, vocabIds: [...new Set(result.vocabIds)] }
}

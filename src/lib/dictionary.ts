import { course } from '../data/course'
import type { SentenceItem, VocabItem } from '../data/types'
import { normalize } from './normalize'

export function examplesFor(word: VocabItem, material = course): SentenceItem[] {
  // Границы слова важны. К «сай» не относится «Сайн байна!».
  const phrase = normalize(word.bxr)
  return [...material.sentences.values()]
    .filter((sentence) => {
      if (sentence.needsReview) return false
      const text = normalize(sentence.bxr)
      return text !== phrase && (' ' + text + ' ').includes(' ' + phrase + ' ')
    })
    .slice(0, 2)
}

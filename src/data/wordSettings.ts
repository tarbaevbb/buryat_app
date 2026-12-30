import type { VocabItem } from './types'

export function defaultUsageHeaders(word: VocabItem) {
  const first = word.usageExamples?.[0]
  if (!first) return []
  if (first.usageNote !== undefined) return ['Слово', 'Значение', 'Особенность']
  if (first.situation === undefined) return ['Часть', 'Значение']
  return [first.grammaticalCase !== undefined ? 'Падеж и вопрос' : 'Ситуация', 'Бурятский', 'Перевод']
}

export function canPracticeTyping(word: VocabItem) {
  return word.pos !== 'sound' && word.pos !== 'letter' &&
    /^[а-яёүөһ]{2,10}$/i.test(word.bxr) && /[үөһ]/i.test(word.bxr)
}

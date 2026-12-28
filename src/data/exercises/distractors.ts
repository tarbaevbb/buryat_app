import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { VocabItem } from '../types'

// Явная группа нужна, когда форму ответа легко угадать, например по знаку вопроса.
export function choiceGroup(word: Pick<VocabItem, 'tags'>) {
  return word.tags.find((tag) => tag.startsWith('choice:'))
}

export function comparableChoices(word: VocabItem, options: VocabItem[]) {
  const group = choiceGroup(word)
  return group ? options.filter((other) => other.tags.includes(group)) : options
}

/**
 * Дистракторы из текущего и уже пройденных уроков.
 *
 * Порядок важен: `buildSelect` берёт варианты с начала пула, поэтому первыми
 * идут слова с общими тегами — они и есть сильные дистракторы («Үдэрэй мэндэ!»
 * против «Үдэшын мэндэ!»). Совпадение только по части речи — слабое:
 * «среда» и «ученик» рядом ничего не проверяют.
 */
export function distractorPool(
  lessonVocab: VocabItem[],
  pos: VocabItem['pos'],
  learnedVocab: VocabItem[],
  anchor?: VocabItem,
): VocabItem[] {
  if (anchor && choiceGroup(anchor)) return comparableChoices(anchor, anyPosPool(lessonVocab, learnedVocab))
  const seen = new Set<string>()
  const pool = [...lessonVocab, ...learnedVocab].filter((v) => {
    if (v.pos !== pos || v.needsReview || seen.has(v.id)) return false
    seen.add(v.id)
    return true
  })
  if (!anchor) return pool

  const anchorTags = new Set(anchor.tags)
  const shared = (v: VocabItem) => v.tags.filter((tag) => anchorTags.has(tag)).length
  const sameLesson = new Set(lessonVocab.map((v) => v.id))
  // Сортировка стабильная: сначала общие теги, затем слова того же урока,
  // затем остальные — внутри группы порядок сохраняется.
  return [...pool].sort((a, b) => {
    const tagDiff = shared(b) - shared(a)
    if (tagDiff !== 0) return tagDiff
    return Number(sameLesson.has(b.id)) - Number(sameLesson.has(a.id))
  })
}

/**
 * Запасной пул без ограничения по части речи.
 *
 * Нужен для редких частей речи: у наречия «муу» в курсе может не быть ни
 * одного «соседа», и тогда задание не построить вовсе. Смешивать части речи
 * в дистракторах нормально — выбор перевода всё равно проверяет смысл.
 */
export function anyPosPool(lessonVocab: VocabItem[], learnedVocab: VocabItem[]): VocabItem[] {
  const seen = new Set<string>()
  return [...lessonVocab, ...learnedVocab].filter((v) => {
    if (v.needsReview || v.pos === 'sound' || v.pos === 'letter' || seen.has(v.id)) return false
    seen.add(v.id)
    return true
  })
}

/**
 * Берёт варианты из начала приоритетного пула, перемешивая только «верх».
 * Полное перемешивание убивало бы смысл сортировки в `distractorPool`.
 */
export function takeTop(pool: VocabItem[], count: number, rng: () => number): VocabItem[] {
  return shuffle(pool.slice(0, Math.min(pool.length, count * 2)), rng).slice(0, count)
}

export function translationKeys(vocab: VocabItem): string[] {
  return [vocab.ru, ...(vocab.ruAlternatives ?? [])].map(normalize)
}

/** Не противопоставляем начало реплики и ту же реплику с подставленным именем. */
export function phraseAndCompletion(left: VocabItem, right: VocabItem): boolean {
  if (left.pos !== 'phrase' || right.pos !== 'phrase') return false
  const a = normalize(left.bxr)
  const b = normalize(right.bxr)
  return (a.includes(' ') && b.startsWith(a + ' ')) || (b.includes(' ') && a.startsWith(b + ' '))
}

export function translationsOverlap(left: VocabItem, right: VocabItem): boolean {
  const rightKeys = new Set(translationKeys(right))
  return translationKeys(left).some((key) => rightKeys.has(key))
}

export function uniqueTranslations(vocab: VocabItem): string[] {
  const seen = new Set<string>()
  return [vocab.ru, ...(vocab.ruAlternatives ?? [])].filter((translation) => {
    const key = normalize(translation)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

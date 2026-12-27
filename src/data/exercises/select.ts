import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { SelectExercise, VocabItem, SentenceItem } from '../types'
import { comparableChoices, phraseAndCompletion, takeTop, translationKeys, translationsOverlap, uniqueTranslations } from './distractors'
import { segmentSentence } from './segment'

export function buildSelect(
  rng: () => number,
  vocab: VocabItem,
  options: VocabItem[],
  optionsCount = 4,
): SelectExercise | null {
  // Не показываем одинаковые переводы под разными карточками. Иначе в
  // упражнении могут оказаться два фактически правильных ответа.
  const answers = uniqueTranslations(vocab)
  const seen = new Set(answers.map(normalize))
  const pool: VocabItem[] = []
  for (const option of comparableChoices(vocab, options)) {
    if (option.id === vocab.id || translationsOverlap(vocab, option) || phraseAndCompletion(vocab, option)) continue
    const keys = translationKeys(option)
    if (keys.some((key) => seen.has(key))) continue
    keys.forEach((key) => seen.add(key))
    pool.push(option)
  }
  // В плитках показываем один канонический ответ: два верных варианта в
  // одном вопросе сбивают с толку (синонимы остаются в `acceptedAnswers`).
  const wrongCount = Math.min(optionsCount - 1, pool.length)
  // Меньше трёх вариантов — это угадывание 50/50, такое задание не даём.
  if (wrongCount < 2) return null
  const wrong = takeTop(pool, wrongCount, rng)
  const all = shuffle([answers[0], ...wrong.map((option) => option.ru)], rng)
  return {
    kind: 'select',
    id: `select:${vocab.id}`,
    promptLang: 'bxr',
    prompt: vocab.bxr,
    answer: vocab.ru,
    options: all,
    acceptedAnswers: answers,
    vocabId: vocab.id,
  }
}

export function buildReverseSelect(
  rng: () => number,
  vocab: VocabItem,
  options: VocabItem[],
): SelectExercise | null {
  const answerKey = normalize(vocab.bxr)
  const seen = new Set([answerKey])
  const answers = [vocab.bxr]
  const prompt = normalize(vocab.ru)
  const pool = comparableChoices(vocab, options).filter((option) => {
    if (option.id === vocab.id || option.needsReview) return false
    const key = normalize(option.bxr)
    if (seen.has(key)) return false
    seen.add(key)
    // Совпасть должен именно заданный перевод, а не любое общее значение.
    if (translationKeys(option).includes(prompt)) {
      answers.push(option.bxr)
      return false
    }
    if (translationsOverlap(vocab, option) || phraseAndCompletion(vocab, option)) return false
    return true
  })
  if (pool.length < 2) return null
  const wrong = takeTop(pool, answers.length > 1 ? 2 : 3, rng)
  return {
    kind: 'select',
    id: `reverse:${vocab.id}`,
    promptLang: 'ru',
    prompt: vocab.ru,
    answer: vocab.bxr,
    acceptedAnswers: answers,
    options: shuffle([...answers.slice(0, 2), ...wrong.map((option) => option.bxr)], rng),
    vocabId: vocab.id,
  }
}

export function buildSentenceSelect(
  rng: () => number,
  sentence: SentenceItem | undefined,
  sentencePool: SentenceItem[],
  knownVocab: VocabItem[],
): SelectExercise | null {
  const segmentation = sentence && segmentSentence(sentence.bxr, knownVocab)
  if (!sentence || sentence.needsReview || !segmentation) return null

  const meaningAnswers = [sentence.ru]
  if (segmentation.vocabIds.length === 1) {
    const wholePhrase = knownVocab.find((item) => item.id === segmentation.vocabIds[0])
    if (wholePhrase?.pos === 'phrase') meaningAnswers.push(...(wholePhrase.ruAlternatives ?? []))
  }
  const acceptedAnswers = [...new Map(meaningAnswers.map((answer) => [normalize(answer), answer])).values()]
  const task = {
    kind: 'select' as const,
    id: `sentence-select:${sentence.id}`,
    promptLang: 'bxr' as const,
    prompt: sentence.bxr,
    answer: acceptedAnswers[0],
    acceptedAnswers,
    vocabId: segmentation.vocabIds[0],
    sentenceId: sentence.id,
    relatedVocabIds: segmentation.vocabIds,
  }
  if (sentence.ruDistractors) {
    const options = [sentence.ru, ...sentence.ruDistractors.map((value) => value.trim())]
    const keys = new Set(acceptedAnswers.map(normalize))
    for (const option of options.slice(1)) {
      const key = normalize(option)
      if (!key || keys.has(key)) return null
      keys.add(key)
    }
    return { ...task, options: shuffle(options, rng) }
  }
  const seen = new Set(acceptedAnswers.map(normalize))
  const distractors = shuffle(sentencePool, rng).filter((candidate) => {
    if (candidate.id === sentence.id || candidate.needsReview || candidate.ruDistractors) return false
    const candidateSegmentation = segmentSentence(candidate.bxr, knownVocab)
    if (!candidateSegmentation) return false
    const candidateMeanings = [candidate.ru]
    if (candidateSegmentation.vocabIds.length === 1) {
      const wholePhrase = knownVocab.find((item) => item.id === candidateSegmentation.vocabIds[0])
      if (wholePhrase?.pos === 'phrase') candidateMeanings.push(...(wholePhrase.ruAlternatives ?? []))
    }
    const keys = candidateMeanings.map(normalize)
    if (keys.some((key) => !key || seen.has(key))) return false
    keys.forEach((key) => seen.add(key))
    return true
  })
  const wrongCount = Math.min(4 - 1, distractors.length)
  // Меньше трёх вариантов — угадывание, такое задание не даём.
  if (wrongCount < 2) return null

  const options = shuffle(
    [acceptedAnswers[0], ...distractors.slice(0, wrongCount).map((item) => item.ru)],
    rng,
  )
  return { ...task, options }
}

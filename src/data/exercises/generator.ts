import { practiceSpelling } from './spelling'
import { practiceNewWords } from './practice'
import { isWeak } from '../../lib/wordSchedule'
import type { WordStat } from '../../lib/progress'
import { course as published } from '../course'
import { hashString, makeRng, shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { Course, Exercise, SentenceItem, VocabItem } from '../types'
import { anyPosPool, distractorPool } from './distractors'
import { buildSelect, buildReverseSelect, buildSentenceSelect } from './select'
import { buildMatch } from './match'
import { buildSentenceTask } from './build'
import { dialogueTasks } from './dialogue'
import { segmentSentence } from './segment'

const MAX_LESSON_EXERCISES = 18

export interface GenerateOptions {
  /**
   * Статистика по словам (ошибки/показы). Если передана, в разминку
   * попадают слова, где ученик чаще ошибался, а не случайные.
   */
  wordStats?: Record<string, Pick<WordStat, 'errors' | 'seen' | 'schedule'>>
  /** Номер попытки: каждое повторное прохождение даёт другой набор. */
  attempt?: number
}

export function generateExercises(
  lessonId: string,
  target = 10,
  options: GenerateOptions = {},
  course: Course = published,
): Exercise[] {
  if (target <= 0) return []
  const lessonIndex = course.lessons.findIndex((l) => l.id === lessonId)
  if (lessonIndex < 0) return []
  const lesson = course.lessons[lessonIndex]

  // Соль по попытке: без неё второй заход выдаёт ровно те же задания,
  // и слабое место можно «заучить» по порядку, а не выучить.
  const seed = options.attempt && options.attempt > 0 ? `${lessonId}#${options.attempt}` : lessonId
  const rng = makeRng(hashString(seed))
  const vocab = lesson.vocabIds
    .map((id) => course.vocab.get(id))
    .filter((v): v is VocabItem => Boolean(v && !v.needsReview))
  if (vocab.length === 0) return []
  const learnedIds = new Set(
    course.lessons.slice(0, lessonIndex).flatMap((previousLesson) => previousLesson.vocabIds),
  )
  const learnedVocab = [...learnedIds]
    .map((id) => course.vocab.get(id))
    .filter((v): v is VocabItem => Boolean(v && !v.needsReview))

  const knownVocabById = new Map([...learnedVocab, ...vocab].map((item) => [item.id, item]))
  const knownVocab = [...knownVocabById.values()]
  const availableSentenceIds = [
    ...new Set(
      course.lessons.slice(0, lessonIndex + 1).flatMap((previousLesson) => previousLesson.sentenceIds),
    ),
  ]
  const sentencePool = availableSentenceIds
    .map((id) => course.sentences.get(id))
    .filter((sentence): sentence is SentenceItem => Boolean(sentence && !sentence.needsReview))

  function* phraseTasks() {
    let count = 0
    for (const sentenceId of lesson.sentenceIds) {
      const sentence = course.sentences.get(sentenceId)
      if (!sentence) continue
      if (sentence.ruDistractors) {
        if (lesson.exerciseKinds && !lesson.exerciseKinds.includes('select')) continue
        const choice = buildSentenceSelect(rng, sentence, [], knownVocab)
        if (choice) yield choice
        continue
      }
      if (lesson.exerciseKinds && !lesson.exerciseKinds.includes('build')) continue
      // Пропуски и авторские варианты не занимают места трёх обычных сборок.
      if (count >= 3 && !sentence.gapWord) continue
      const task = buildSentenceTask(rng, sentence, knownVocab)
      if (!task) continue
      if (!task.gap) count++
      yield task
    }
  }

  const arrange = (tasks: Exercise[]) =>
    practiceSpelling(
      lesson,
      practiceNewWords(lesson, tasks, vocab, learnedVocab, rng, options.attempt ?? 0, target),
      vocab,
      rng,
    )
  if (lesson.scenes?.length) {
    const tasks = arrange(dialogueTasks(lesson, vocab, knownVocabById, target, options.attempt, rng, phraseTasks))
    // В разминке перед диалогом повторяем одно трудное слово из предыдущих уроков раздела.
    const stats = options.wordStats
    if (!stats || lesson.kind === 'review') return tasks
    const previous = new Set(course.lessons.slice(0, lessonIndex)
      .filter((l) => l.unitId === lesson.unitId).flatMap((l) => l.newVocabIds))
    const weak = learnedVocab
      .filter((v) => previous.has(v.id) && !lesson.vocabIds.includes(v.id) && stats[v.id] && isWeak(stats[v.id]))
      .sort((a, b) => stats[b.id].errors - stats[a.id].errors)[0]
    if (weak) {
      const recall = buildReverseSelect(rng, weak, distractorPool([], weak.pos, learnedVocab, weak))
      if (recall && !tasks.some((t) => t.kind !== 'match' && normalize(t.prompt) === normalize(recall.prompt)))
        tasks.unshift(recall)
    }
    return tasks
  }

  const exercises: Exercise[] = []
  const learning = vocab.filter((v) => v.pos !== 'sound' && v.pos !== 'letter')
  const sources = learning.length > 0 ? learning : vocab
  const ordered = shuffle(sources, rng)

  /** Показы уже занятых формулировок — чтобы не спрашивать одно и то же дважды. */
  const usedPrompts = new Set<string>()
  const push = (exercise: Exercise) => {
    if (lesson.exerciseKinds && !lesson.exerciseKinds.includes(exercise.kind)) return
    exercises.push(exercise)
    if (exercise.kind !== 'match') usedPrompts.add(normalize(exercise.prompt))
  }

  /** Какие слова урока уже отработаны хоть одним заданием. */
  const covered = () => {
    const ids = new Set<string>()
    for (const exercise of exercises) {
      for (const id of exerciseVocabIds(exercise, course)) ids.add(id)
    }
    return ids
  }

  /** Новые слова урока, по которым нужно гарантировать хотя бы одно задание. */
  const requiredIds =
    lesson.kind === 'review'
      ? []
      : lesson.newVocabIds.filter((id) => {
          const item = knownVocabById.get(id)
          return Boolean(item && !item.needsReview)
        })

  /**
   * Длина урока зависит от размера словаря: иначе пятнадцать новых слов
   * не помещаются в десять заданий, и половина встречается только как
   * дистрактор. Два задания сверх словаря — на повторение и сопоставление.
   */
  const goal = Math.max(target, Math.min(requiredIds.length + 2, MAX_LESSON_EXERCISES))

  // 1. Сначала — выбор перевода нескольких слов урока.
  for (const item of ordered) {
    if (
      exercises.filter(
        (exercise) => exercise.kind === 'select' && !exercise.sentenceId && exercise.promptLang === 'bxr',
      ).length >= Math.min(3, Math.ceil(goal * 0.3))
    )
      break
    const select = buildSelect(rng, item, distractorPool(vocab, item.pos, learnedVocab, item))
    if (select) push(select)
  }

  // Небольшое накопительное повторение: возвращаем одно недавно встречавшееся
  // слово в обратном направлении, используя только уже изученные варианты.
  const currentIds = new Set(vocab.map((item) => item.id))
  const recentLesson = course.lessons
    .slice(0, lessonIndex)
    .reverse()
    .find((previousLesson) => previousLesson.kind === 'lesson' && previousLesson.newVocabIds.length > 0)
  const recentIds = new Set(recentLesson?.newVocabIds ?? [])
  const candidates = learnedVocab.filter((item) => !currentIds.has(item.id))
  // Приоритет — слова с ошибками: сначала самые проблемные, затем свежие
  // из прошлого урока, затем любые изученные.
  const stats = options.wordStats ?? {}
  const weak = candidates
    .filter((item) => stats[item.id] && isWeak(stats[item.id]))
    .sort((a, b) => (stats[b.id]?.errors ?? 0) - (stats[a.id]?.errors ?? 0))
  const recent = candidates.filter((item) => recentIds.has(item.id))
  const recallItem = weak.length > 0 ? weak[0] : (shuffle(recent, rng)[0] ?? shuffle(candidates, rng)[0])
  if (recallItem && exercises.length < goal - 1) {
    const recall = buildReverseSelect(
      rng,
      recallItem,
      distractorPool(vocab, recallItem.pos, learnedVocab, recallItem),
    )
    if (recall) push(recall)
  }

  // 2. Сборка фраз — единственный тип, где ученик производит ответ сам,
  // поэтому идёт раньше фразового выбора и получает до трёх заданий.
  if (exercises.length < goal) {
    for (const task of phraseTasks()) {
      push(task)
      if (exercises.length >= goal) break
    }
  }

  // 3. Понимание знакомых фраз в контексте — добираем оставшиеся фразы.
  for (const sentenceId of lesson.sentenceIds) {
    if (exercises.length >= goal - 1) break
    if (exercises.filter((exercise) => exercise.kind === 'select' && exercise.sentenceId).length >= 2) break
    const sentence = course.sentences.get(sentenceId)
    // Короткая фраза вида «Мэндээ!» уже спрашивалась как слово — не дублируем.
    if (!sentence || sentence.ruDistractors || usedPrompts.has(normalize(sentence.bxr))) continue
    const select = buildSentenceSelect(rng, sentence, sentencePool, knownVocab)
    if (select) push(select)
  }

  // 4. Сопоставление пар: закрывает до пяти слов сразу, поэтому идёт до добора.
  const uncoveredNow = new Set(requiredIds.filter((id) => !covered().has(id)))
  const match = buildMatch(rng, vocab, 5, uncoveredNow)
  if (match && exercises.length < goal) push(match)

  // 5. Гарантия покрытия: каждое новое слово встречается хотя бы один раз.
  // Это важнее лимита длины — иначе слова снова останутся без заданий.
  for (const id of shuffle(requiredIds, rng)) {
    if (exercises.length >= MAX_LESSON_EXERCISES) break
    if (covered().has(id)) continue
    const item = knownVocabById.get(id)
    if (!item) continue
    // Сначала пробуем дистракторы той же части речи, затем — любые:
    // иначе редкое наречие или существительное остаётся без задания.
    const strict = distractorPool(vocab, item.pos, learnedVocab, item)
    const samePos = strict.filter((candidate) => candidate.id !== item.id)
    const pool = samePos.length >= 2 ? strict : anyPosPool(vocab, learnedVocab)
    const forward = usedPrompts.has(normalize(item.bxr)) ? null : buildSelect(rng, item, pool)
    if (forward) {
      push(forward)
      continue
    }
    const reverse = buildReverseSelect(rng, item, pool)
    if (reverse) push(reverse)
  }

  // 6. Добираем обратным переводом, не повторяя уже заданный вопрос.
  for (const item of ordered) {
    if (exercises.length >= goal) break
    if (
      exercises.some(
        (exercise) => exercise.kind === 'select' && exercise.vocabId === item.id && !exercise.sentenceId,
      )
    )
      continue
    if (usedPrompts.has(normalize(item.ru))) continue
    const reverse = buildReverseSelect(rng, item, distractorPool(vocab, item.pos, learnedVocab, item))
    if (reverse) push(reverse)
  }

  // Перемешиваем, но первое задание оставляем «выбор перевода» — мягкий вход.
  const [first, ...rest] = exercises
  return arrange([first, ...shuffle(rest, rng)].slice(0, MAX_LESSON_EXERCISES).filter(Boolean))
}

export function exerciseCount(lessonId: string): number {
  return generateExercises(lessonId).length
}

/**
 * Слова, затронутые заданием — для статистики ошибок и повторения.
 * Для `select` это слово задания; для `match` — все пары; для `build` —
 * слова предложения, которые есть в словаре курса.
 * Пунктуация предложения («гэр.») при сопоставлении отбрасывается.
 */
export function exerciseVocabIds(exercise: Exercise, course: Course = published): string[] {
  if (exercise.kind === 'select') return exercise.relatedVocabIds ?? [exercise.vocabId]
  if (exercise.kind === 'match') return exercise.pairs.map((p) => p.vocabId)
  // Для сборки берём слова, посчитанные при генерации по изученному словарю:
  // повторная сегментация по всему курсу подхватывала слова из будущих уроков.
  if (exercise.relatedVocabIds) return exercise.relatedVocabIds

  const sentence = course.sentences.get(exercise.sentenceId)
  if (!sentence) return []
  return segmentSentence(sentence.bxr, [...course.vocab.values()])?.vocabIds ?? []
}

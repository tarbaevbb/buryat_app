import { buildMatch } from './match'
import type { Exercise, Lesson, VocabItem } from '../types'
import { normalize } from '../../lib/normalize'
import { shuffle } from '../../lib/rng'
import { buildReverseSelect, buildSelect } from './select'
import { distractorPool } from './distractors'

/** Блок из 3–5 слов даёт 2–4 других вопроса до обратного перевода. */
export function practiceNewWords(
  lesson: Lesson,
  tasks: Exercise[],
  vocab: VocabItem[],
  learned: VocabItem[],
  rng: () => number,
  attempt: number,
  target: number,
): Exercise[] {
  if (!lesson.newVocabIds.length || (lesson.exerciseKinds && !lesson.exerciseKinds.includes('select')))
    return tasks
  const fresh = new Set(lesson.newVocabIds)
  const items = vocab.filter((item) => fresh.has(item.id))
  // Синонимы из одного блока должны встретиться до общего обратного перевода.
  const shared = (word: VocabItem) => items.some((v) => v.id !== word.id && normalize(v.ru) === normalize(word.ru))
  const queue = [...items]
  if (!lesson.scenes || attempt) {
    const positions = items.flatMap((v, i) => shared(v) ? [] : [i])
    shuffle(positions, rng).forEach((from, i) => { queue[positions[i]] = items[from] })
  }
  const result: Exercise[] = []
  const used = new Set<string>()
  const key = (task: Exclude<Exercise, { kind: 'match' }>) => task.promptLang + ':' + normalize(task.prompt)
  const extra = tasks.filter((t) => t.kind !== 'select' || t.context || t.sentenceId || !fresh.has(t.vocabId))
  const scenes = extra.filter((t) => t.kind === 'select' && t.context)
  const pool = [...vocab, ...learned]
  const keepPhrases = lesson.spelling || tasks.some((t) => t.kind === 'build' && t.gap)

  while (queue.length) {
    // Не оставляем в хвосте один или два вопроса.
    const size = Math.ceil(queue.length / Math.ceil(queue.length / 5))
    const block = queue.splice(0, size)
    const reverse: Exercise[] = []
    for (const word of block) {
      const strict = distractorPool(vocab, word.pos, learned, word)
      const first = buildSelect(rng, word, strict) ?? buildSelect(rng, word, pool)
      const recall = buildReverseSelect(rng, word, strict) ?? buildReverseSelect(rng, word, pool)
      if (!first || !recall) return tasks
      result.push(first)
      used.add(key(first))
      reverse.push(recall)
    }
    for (let n = block.length; n < 3; n++) {
      const index = extra.findIndex(
        (t) => t.kind === 'select' && !t.context && !t.sentenceId && !used.has(key(t)),
      )
      if (index >= 0) {
        const [filler] = extra.splice(index, 1)
        if (filler.kind !== 'match') used.add(key(filler))
        result.push(filler)
        continue
      }
      // Для урока из одного-двух новых слов берём разминку из предыдущих.
      const filler = learned.find((v) => !used.has('bxr:' + normalize(v.bxr)))
      const task = filler && buildSelect(rng, filler, pool)
      if (!task) break
      used.add(key(task))
      result.push(task)
    }
    // В пятёрке к шестому заданию первые три слова уже пора проверить.
    // Последние два проверим обратным переводом после пар.
    if (size === 5 && (!lesson.exerciseKinds || lesson.exerciseKinds.includes('match'))) {
      const match = buildMatch(rng, block.slice(0, 3))
      if (match) reverse.splice(0, 3, match)
    }
    // Если перевод совпадает с заданием на сборку, оставляем сборку.
    // В уроках с пропусками нужно сохранить и те фразы, которые уже встретились в первом блоке.
    if (!queue.length || keepPhrases) {
      for (const task of extra) {
        if (task.kind !== 'build' || queue.some((word) => task.relatedVocabIds?.includes(word.id))) continue
        const index = reverse.findIndex(
          (t) =>
            t.kind === 'select' && key(t) === key(task) && normalize(t.answer) === normalize(task.answer),
        )
        if (index >= 0) reverse[index] = task
      }
    }
    // Учитываем только оставшиеся вопросы. Пары могли заменить выбор перевода.
    for (const task of reverse) {
      // Один вопрос на обратный перевод закрепляет все показанные синонимы.
      if (task.kind === 'select' && used.has(key(task))) {
        const previous = result.find((t) =>
          t.kind === 'select' && key(t) === key(task) &&
          block.some((word) => word.id === t.vocabId) &&
          t.options.includes(task.answer) && t.acceptedAnswers?.includes(task.answer),
        )
        if (previous?.kind === 'select') {
          previous.relatedVocabIds = [...(previous.relatedVocabIds ?? [previous.vocabId]), task.vocabId]
          continue
        }
      }
      if (task.kind !== 'match') used.add(key(task))
      result.push(task)
    }
  }

  // Оставляем место для авторских реплик, сборки и пар.
  const limit = scenes.length ? 12 : Math.max(target, result.length + 3)
  const priority = (task: Exercise) => {
    if (task.kind === 'build' || (lesson.scenes?.length && task.kind === 'select' && task.sentenceId)) return 1
    if (task.kind === 'match') return 2
    if (!task.sentenceId && !task.context && !vocab.some((v) => v.id === task.vocabId)) return 0
    return 3
  }
  for (const task of extra.sort((a, b) => priority(a) - priority(b))) {
    // Сохраняем письменные задания и все фразы уроков с пропусками.
    const requiredBuild =
      task.kind === 'build' && (keepPhrases || !result.some((t) => t.kind === 'build'))
    const authoredChoice = lesson.scenes?.length && task.kind === 'select' && task.sentenceId
    if (!requiredBuild && !authoredChoice && result.length + scenes.length >= limit) break
    if (task.kind === 'select' && task.context) continue
    if (task.kind === 'match' && result.some((t) => t.kind === 'match')) continue
    if (task.kind !== 'match') {
      if (used.has(key(task))) continue
      used.add(key(task))
    }
    result.push(task)
  }
  return [...result, ...scenes]
}

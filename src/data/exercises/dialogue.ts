import { sceneAnswers } from '../scenes'
import { shuffle } from '../../lib/rng'
import { normalize } from '../../lib/normalize'
import type { Exercise, Lesson, VocabItem, BuildExercise, SelectExercise } from '../types'
import { buildSelect } from './select'
import { buildMatch } from './match'

// Реплики идут в авторском порядке после словарной тренировки.
export function dialogueTasks(
  lesson: Lesson,
  vocab: VocabItem[],
  knownVocabById: Map<string, VocabItem>,
  target: number,
  attempt: number | undefined,
  rng: () => number,
  phraseTasks: () => Iterable<BuildExercise | SelectExercise>,
): Exercise[] {
  if (!lesson.scenes?.length) return []
  const tasks: Exercise[] = []
  const enabled = lesson.exerciseKinds ?? ['select', 'match', 'build']
  if (enabled.includes('select')) {
    const fresh = new Set(lesson.newVocabIds)
    const pool = (fresh.size && !attempt ? [...vocab] : shuffle(vocab, rng)).sort(
      (a, b) => Number(fresh.has(b.id)) - Number(fresh.has(a.id)),
    )
    for (const item of pool.slice(0, Math.max(fresh.size, target - lesson.scenes.length - 1))) {
      const task = buildSelect(rng, item, vocab)
      if (task) tasks.push(task)
    }
  }
  const match = enabled.includes('match') && buildMatch(rng, vocab)
  if (match) tasks.push(match)
  if (enabled.includes('build') || enabled.includes('select')) {
    const prompts = new Set(lesson.scenes.map((scene) => normalize(scene.prompt)))
    for (const task of phraseTasks()) {
      const prompt = normalize(task.prompt)
      if (prompts.has(prompt)) continue
      tasks.push(task)
      prompts.add(prompt)
    }
  }
  if (enabled.includes('select')) {
    for (const [i, scene] of lesson.scenes.entries()) {
      const choices = scene.choices.map((id) => knownVocabById.get(id))
      const answers = sceneAnswers(scene).map((id) => knownVocabById.get(id))
      const correct = answers[0]
      const partner = scene.partnerId ? knownVocabById.get(scene.partnerId) : undefined
      if (!correct || choices.some((v) => !v) || (scene.partnerId && !partner)) continue
      tasks.push({
        kind: 'select',
        id: lesson.id + ':scene:' + i,
        promptLang: 'ru',
        prompt: scene.prompt,
        answer: correct.bxr,
        acceptedAnswers: answers.map((v) => v!.bxr),
        vocabId: correct.id,
        options: shuffle(
          choices.map((v) => v!.bxr),
          rng,
        ),
        context: {
          partner: partner?.bxr,
          translation: correct.ru,
          explanation: scene.explanation,
          clockHour: scene.clockHour,
        },
      })
    }
  }
  return tasks
}

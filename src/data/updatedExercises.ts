import type { LessonResult } from '../lib/progress'
import { addWords, completedWords } from './courseUpdates'
import { exerciseVersions } from './exerciseVersions'
import { exerciseVocabIds, generateExercises } from './exercises'
import type { Course, Exercise, Lesson } from './types'

export interface UpdatedLesson {
  lesson: Lesson
  version: number
  tasks: Exercise[]
  newWords: string[]
}

export function updatedLessons(course: Course, results: Record<string, LessonResult>): UpdatedLesson[] {
  const learned = new Set(Object.values(results).flatMap(completedWords))
  return course.lessons.flatMap((lesson) => {
    const revision = exerciseVersions[lesson.id]
    const result = results[lesson.id]
    if (!result || !revision || (result.material?.exerciseVersion ?? 1) >= revision.version) return []

    const generated = generateExercises(lesson.id, 10, {}, course)
    const tasks: Exercise[] = []
    for (const key of revision.tasks) {
      const task = generated.find((t) =>
        t.kind === 'select' && t.context ? 'scene:' + t.vocabId === key : t.id === key,
      )
      // Не закрываем версию частичным комплектом, если редактор убрал упражнение.
      if (!task) return []
      tasks.push(task)
    }
    if (!tasks.length) return []
    const covered = new Set(tasks.flatMap((task) => exerciseVocabIds(task, course)))
    const newWords = lesson.newVocabIds.filter((id) => covered.has(id) && !learned.has(id))
    return [{ lesson, version: revision.version, tasks, newWords }]
  })
}

export function completeUpdate(update: UpdatedLesson, previous: LessonResult): LessonResult {
  const material = addWords(update.lesson, previous, update.newWords)
  return {
    ...previous,
    material: { ...material, exerciseVersion: Math.max(material.exerciseVersion ?? 1, update.version) },
  }
}

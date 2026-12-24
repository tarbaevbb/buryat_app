import type { Course, Exercise, Lesson, VocabItem } from '../../data/types'
import { exerciseVocabIds } from '../../data/exercises'

/** Карточки идут перед первой проверкой слова и не входят в оцениваемую сессию. */
export function introductions(course: Course, lesson: Lesson, tasks: Exercise[]) {
  const remaining = new Set(lesson.newVocabIds)
  return tasks.map((task) => {
    const cards: VocabItem[] = []
    for (const id of exerciseVocabIds(task, course)) {
      const word = course.vocab.get(id)
      if (remaining.delete(id) && word) cards.push(word)
    }
    return cards
  })
}

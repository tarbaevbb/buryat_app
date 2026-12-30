import { original } from '../../data/course'
import type { GrammarLesson } from '../../data/types'

export const grammar = original.grammar ?? []

export function groupTopics(lessons: GrammarLesson[]) {
  const topics = new Map<string, GrammarLesson[]>()
  for (const lesson of lessons) {
    const key = lesson.topic ? 'topic:' + lesson.topic : 'rule:' + lesson.id
    const group = topics.get(key)
    if (group) group.push(lesson)
    else topics.set(key, [lesson])
  }
  return [...topics.values()]
}

export const topics = groupTopics(grammar)

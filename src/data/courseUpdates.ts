import type { Course, Lesson } from './types'
import type { LessonResult } from '../lib/progress'
import { hashString } from '../lib/rng'
import { exerciseVersions } from './exerciseVersions'
import { currentWordId } from './wordIds'
import baseline from './legacyLessons.json'

// Immutable snapshot of 6db8fa7. Results without a manifest predate lesson versions.
const legacy: Record<string, string[]> = baseline

export interface LessonMaterial {
  exerciseVersion?: number
  version: string
  words: string[]
}

function manifest(ids: Iterable<string>): LessonMaterial {
  const words = [...ids].sort()
  return { version: hashString(JSON.stringify(words)).toString(16), words }
}

export function materialFor(lesson: Lesson) {
  const revision = exerciseVersions[lesson.id]
  const material = manifest(lesson.newVocabIds)
  return revision ? { ...material, exerciseVersion: revision.version } : material
}

// A late response from a device with fewer words cannot downgrade a completed version.
export function mergeMaterial(local: LessonResult, remote: LessonResult) {
  if (!local.material && !remote.material) return undefined
  const words = new Set([...completedWords(local), ...completedWords(remote)])
  const complete = [local.material, remote.material].find(
    (item) => item?.words.length === words.size && item.version !== 'legacy',
  )
  const exerciseVersion = Math.max(
    local.material?.exerciseVersion ?? 1,
    remote.material?.exerciseVersion ?? 1,
  )
  const merged = complete ?? manifest(words)
  return exerciseVersion > 1 ? { ...merged, exerciseVersion } : merged
}

export function completedWords(result: LessonResult) {
  return [...new Set((result.material?.words ?? legacy[result.lessonId] ?? []).map(currentWordId))]
}

// Изучение отдельных карточек не закрывает обновление заданий.
export function addWords(lesson: Lesson, previous?: LessonResult, ids?: string[]): LessonMaterial {
  const current = materialFor(lesson)
  const words = new Set([...(previous ? completedWords(previous) : []), ...(ids ?? lesson.newVocabIds)])
  const exerciseVersion = Math.max(
    previous?.material?.exerciseVersion ?? 1,
    ids ? 1 : (current.exerciseVersion ?? 1),
  )
  return {
    ...(exerciseVersion > 1 ? { exerciseVersion } : {}),
    version: current.words.every((id) => words.has(id))
      ? current.version
      : (previous?.material?.version ?? 'legacy'),
    words: [...words].sort(),
  }
}

export function missingWords(course: Course, results: Record<string, LessonResult>) {
  const learned = new Set(Object.values(results).flatMap(completedWords))
  return course.lessons.flatMap((lesson) =>
    !results[lesson.id]
      ? []
      : lesson.newVocabIds.flatMap((id) => {
          const word = course.vocab.get(id)
          return !word || word.needsReview || learned.has(id) ? [] : [{ lesson, word }]
        }),
  )
}

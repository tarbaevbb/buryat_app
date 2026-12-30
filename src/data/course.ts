import type { Course, Lesson, SentenceItem, Unit, VocabItem } from './types'
import { hashString } from '../lib/rng'
import content from './content.json'
import type { ExerciseKind, GrammarLesson, Workshop } from './types'

export interface Content {
  grammar?: GrammarLesson[]
  workshops?: Workshop[]
  units: UnitSpec[]
  vocab: VocabItem[]
  sentences: SentenceItem[]
}

export const original = content as Content
export const courseVersion = hashString(JSON.stringify(original)).toString(16)
export const allVocabItems = original.vocab
export const allSentenceItems = original.sentences

export interface LessonSpec extends Pick<Lesson, 'goal' | 'scenes' | 'spelling'> {
  id: string
  title: string
  titleBxr: string
  kind?: 'lesson' | 'review'
  vocabIds: string[]
  exerciseKinds?: ExerciseKind[]
  sentenceIds: string[]
}

export interface UnitSpec {
  id: string
  title: string
  titleBxr: string
  description: string
  color: string
  colorShadow: string
  emoji: string
  lessons: LessonSpec[]
}

export function buildCourse({ units: unitSpecs, vocab, sentences }: Content): Course {
  const vocabById = new Map(vocab.map((v) => [v.id, v]))
  const sentenceById = new Map(sentences.map((s) => [s.id, s]))
  const alreadyIntroducedVocab = new Set<string>()

  function buildUnit(spec: UnitSpec): { unit: Unit; lessons: Lesson[] } {
    const lessons: Lesson[] = spec.lessons.map((l, index) => {
      const availableIds = l.vocabIds.filter((id) =>
        Boolean(vocabById.get(id) && !vocabById.get(id)?.needsReview),
      )
      const newVocabIds =
        l.kind === 'review' ? [] : availableIds.filter((id) => !alreadyIntroducedVocab.has(id))
      newVocabIds.forEach((id) => alreadyIntroducedVocab.add(id))
      return {
        id: l.id,
        unitId: spec.id,
        index,
        title: l.title,
        titleBxr: l.titleBxr,
        kind: l.kind ?? 'lesson',
        // Сомнительные единицы не попадают в обучение и повторение до проверки.
        vocabIds: availableIds,
        // В уроке «повторение» новой лексики нет — всё уже встречалось в разделе.
        newVocabIds,
        sentenceIds: l.sentenceIds,
        exerciseKinds: l.exerciseKinds,
        goal: l.goal,
        scenes: l.scenes,
        spelling: l.spelling,
      }
    })

    const unit: Unit = {
      id: spec.id,
      index: unitSpecs.indexOf(spec),
      title: spec.title,
      titleBxr: spec.titleBxr,
      description: spec.description,
      color: spec.color,
      colorShadow: spec.colorShadow,
      emoji: spec.emoji,
      lessonIds: lessons.map((l) => l.id),
    }

    return { unit, lessons }
  }

  const built = unitSpecs.map(buildUnit)

  return {
    units: built.map((b) => b.unit),
    lessons: built.flatMap((b) => b.lessons),
    vocab: vocabById,
    sentences: sentenceById,
  }
}
export const course = buildCourse(original)

export function getLesson(lessonId: string): Lesson | undefined {
  return course.lessons.find((l) => l.id === lessonId)
}

export function getUnit(unitId: string): Unit | undefined {
  return course.units.find((u) => u.id === unitId)
}

export function getVocab(id: string): VocabItem | undefined {
  return course.vocab.get(id)
}

export function getSentence(id: string): SentenceItem | undefined {
  return course.sentences.get(id)
}

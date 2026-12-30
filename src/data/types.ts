/** Части речи и типы лексики. */
export type Pos =
  | 'noun'
  | 'verb'
  | 'adj'
  | 'num'
  | 'pron'
  | 'adv'
  | 'phrase'
  | 'sound'
  | 'letter'

export interface TeachingNotes {
  explanation?: string
  recording?: { file: string; text: string }
}

export interface VocabItem extends TeachingNotes {
  id: string
  /** Бурятское написание (кириллица, с ө/ү/һ). */
  bxr: string
  /** Русский перевод. */
  ru: string
  /** Допустимые варианты перевода, которые тоже считаются правильными. */
  ruAlternatives?: string[]
  /** Только для письменного перевода слова с русского в тренажёре. */
  typingAlternatives?: string[]
  picture?: { text: string; emoji: string }
  usageHeaders?: string[]
  /** Примеры употребления или разбор слова по частям (без situation). */
  usageExamples?: { usageNote?: string; grammaticalCase?: string; situation?: string; bxr: string; ru: string }[]
  pos: Pos
  tags: string[]
  note?: string
  /** true — формулировку надо проверить носителем (см. docs/content-review.md). */
  needsReview?: boolean
}

export interface SentenceItem extends TeachingNotes {
  /** Слово для письменного восстановления вместо сборки из плиток. */
  gapWord?: string
  /** Другие допустимые слова только для этого пропуска. */
  gapAlternatives?: string[]
  /** Варианты для выбора перевода вместо сборки. Верный ответ берётся из ru. */
  ruDistractors?: string[]
  id: string
  bxr: string
  ru: string
  tags: string[]
  needsReview?: boolean
}

export interface Unit {
  id: string
  index: number
  title: string
  titleBxr: string
  description: string
  /** HEX-цвет темы раздела. */
  color: string
  colorShadow: string
  emoji: string
  lessonIds: string[]
}

export interface Scene {
  explanation?: string
  clockHour?: number
  prompt: string
  choices: string[]
  /** По одной отметке для каждого варианта в редакторе. */
  correct?: boolean[]
  /** Старые черновики задавали количество верных вариантов в начале списка. */
  acceptedCount?: number
  partnerId?: string
}

export interface Lesson {
  spelling?: Record<string, string>
  goal?: string
  scenes?: Scene[]
  exerciseKinds?: ExerciseKind[]
  id: string
  unitId: string
  index: number
  title: string
  titleBxr: string
  /** review — только повторение ранее пройденного, без новой лексики. */
  kind: 'lesson' | 'review'
  /** Все слова урока (для дистракторов). */
  vocabIds: string[]
  /** Новые слова урока (попадают в словарь). */
  newVocabIds: string[]
  sentenceIds: string[]
}

export type ExerciseKind = 'select' | 'build' | 'match'

export interface SelectExercise {
  spelling?: { mask: string; full: string }
  context?: { partner?: string; translation: string; explanation?: string; clockHour?: number }
  kind: 'select'
  id: string
  promptLang: 'ru' | 'bxr'
  prompt: string
  answer: string
  /** Несколько верных вариантов ответа, если у слова есть синонимичные переводы. */
  acceptedAnswers?: string[]
  options: string[]
  vocabId: string
  /** Фразовый выбор учитывает все слова из предложения в статистике. */
  sentenceId?: string
  relatedVocabIds?: string[]
}

export interface BuildExercise {
  gap?: { prompt: string; word: string }
  kind: 'build'
  id: string
  promptLang: 'ru' | 'bxr'
  prompt: string
  answer: string
  /** Плитки: слова ответа + дистракторы, перемешаны. */
  tokens: string[]
  sentenceId: string
  /** Слова из словаря, которые реально встретились в собранной фразе. */
  relatedVocabIds?: string[]
}

export interface MatchPair {
  bxr: string
  ru: string
  vocabId: string
}

export interface MatchExercise {
  kind: 'match'
  id: string
  pairs: MatchPair[]
}

export type Exercise = SelectExercise | BuildExercise | MatchExercise

export interface WorkshopLine {
  bxr: string
  ru: string
}

export interface WorkshopTask {
  kind: 'choice' | 'input' | 'self'
  prompt: string
  options?: string[]
  /** Допустимые ответы. Для самопроверки — образец реплики. */
  answers: string[]
  explanation: string
}

export interface GrammarSection {
  title: string
  text: string
  examples: WorkshopLine[]
}

export interface GrammarLesson {
  id: string
  /** Общее название для нескольких уроков, например «Падежи». */
  topic?: string
  title: string
  goal: string
  sections: GrammarSection[]
  tasks: WorkshopTask[]
  source: string
  vocabIds: string[]
  sentenceIds: string[]
}

export interface Workshop {
  unitId: string
  title: string
  goal: string
  theory: string
  examples: WorkshopLine[]
  dialogue: WorkshopLine[]
  source: string
  tasks: WorkshopTask[]
}

export interface Course {
  units: Unit[]
  lessons: Lesson[]
  vocab: Map<string, VocabItem>
  sentences: Map<string, SentenceItem>
}

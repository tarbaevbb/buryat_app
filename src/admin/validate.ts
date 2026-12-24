import { z } from 'zod'
import { buildCourse, type Content } from '../data/course'
import { generateExercises, exerciseVocabIds } from '../data/exercises'
import { normalize } from '../lib/normalize'

const id = z.string().regex(/^[a-z0-9_]+$/)
const text = z.string().refine((value) => value.trim().length > 0)
const entry = { id, bxr: text, ru: text, tags: z.array(z.string()), needsReview: z.boolean().optional() }
const title = { id, title: text, titleBxr: text }
const scene = z.strictObject({ prompt: text, choices: z.array(id).min(3), partnerId: id.optional() })
const lesson = z.strictObject({
  ...title,
  goal: text.optional(),
  scenes: z.array(scene).optional(),
  kind: z.enum(['lesson', 'review']).optional(),
  vocabIds: z.array(id),
  sentenceIds: z.array(id),
  exerciseKinds: z.array(z.enum(['select', 'match', 'build'])).optional(),
})
const schema = z.strictObject({
  units: z
    .array(
      z.strictObject({
        ...title,
        emoji: text,
        color: text,
        colorShadow: text,
        description: z.string(),
        lessons: z.array(lesson),
      }),
    )
    .min(1),
  vocab: z.array(
    z.strictObject({
      ...entry,
      pos: z.enum(['noun', 'verb', 'adj', 'num', 'pron', 'adv', 'phrase', 'sound', 'letter']),
      note: z.string().optional(),
      ruAlternatives: z.array(text).optional(),
    }),
  ),
  sentences: z.array(z.strictObject(entry)),
})

export function validate(input: unknown, previous?: Content) {
  const result = schema.safeParse(input)
  if (!result.success) return result.error.issues.map((i) => 'Проверьте поле ' + i.path.join('.'))
  const data = result.data
  const errors: string[] = []
  const course = buildCourse(data)
  function unique(ids: string[], name: string) {
    const seen = new Set<string>()
    for (const key of ids) {
      if (seen.has(key)) errors.push(name + ': повторяется ' + key)
      seen.add(key)
    }
  }
  const lessons = data.units.flatMap((u) => u.lessons)
  for (const [name, items, old] of [
    ['Разделы', data.units, previous?.units],
    ['Уроки', lessons, previous?.units.flatMap((u) => u.lessons)],
    ['Словарь', data.vocab, previous?.vocab],
    ['Предложения', data.sentences, previous?.sentences],
  ] as const) {
    const ids = items.map((i) => i.id)
    unique(ids, name)
    for (const item of old ?? [])
      if (!ids.includes(item.id)) errors.push(name + ': нельзя удалить опубликованный ID ' + item.id)
  }
  const learned = new Set<string>()
  for (const u of data.units) {
    if (
      u.lessons.length < 2 ||
      u.lessons.at(-1)?.kind !== 'review' ||
      u.lessons.filter((l) => l.kind === 'review').length !== 1
    )
      errors.push(u.title + ': нужен урок и одно итоговое повторение')
    for (const l of u.lessons) {
      const name = l.title + ' (' + l.id + ')'
      unique(l.vocabIds, name)
      unique(l.sentenceIds, name)
      for (const key of l.vocabIds) {
        if (!course.vocab.has(key)) errors.push(name + ': нет слова ' + key)
        else if (!course.vocab.get(key)?.needsReview) {
          if (l.kind === 'review' && !learned.has(key))
            errors.push(name + ': новое слово в повторении ' + key)
          else learned.add(key)
        }
      }
      for (const key of l.sentenceIds)
        if (!course.sentences.has(key)) errors.push(name + ': нет предложения ' + key)
      for (const scene of l.scenes ?? []) {
        const refs = scene.partnerId ? [...scene.choices, scene.partnerId] : scene.choices
        for (const key of refs) if (!learned.has(key)) errors.push(name + ': недоступная реплика ' + key)
        unique(
          scene.choices.map((key) => normalize(course.vocab.get(key)?.bxr ?? '')),
          name,
        )
        if (!l.vocabIds.includes(scene.choices[0])) errors.push(name + ': добавьте ответ в словарь урока')
      }
      if (l.scenes?.length && l.exerciseKinds && !l.exerciseKinds.includes('select'))
        errors.push(name + ': включите выбор реплик')
      const tasks = generateExercises(l.id, 10, {}, course)
      const fresh = course.lessons.find((item) => item.id === l.id)!.newVocabIds
      if (tasks.length < Math.max(4, fresh.length))
        errors.push(
          name +
            ': заданий ' +
            tasks.length +
            ', нужно минимум ' +
            Math.max(4, fresh.length) +
            '. Добавьте слова или включите другие типы заданий.',
        )
      const covered = new Set(tasks.flatMap((t) => exerciseVocabIds(t, course)))
      const missing = fresh.filter((key) => !covered.has(key))
      if (missing.length) errors.push(name + ': без задания — ' + missing.join(', '))
      unique(
        tasks.flatMap((t) => (t.kind === 'match' ? [] : [t.promptLang + ' ' + normalize(t.prompt)])),
        name,
      )
    }
  }
  return errors
}

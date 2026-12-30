import { canPracticeTyping, defaultUsageHeaders } from '../data/wordSettings'
import { sceneAnswers } from '../data/scenes'
import { voiceName } from '../lib/recording'
import { z } from 'zod'
import { buildCourse, type Content } from '../data/course'
import type { WorkshopTask } from '../data/types'
import { generateExercises, exerciseVocabIds } from '../data/exercises'
import { normalize } from '../lib/normalize'
import { gapPrompt } from '../data/exercises/build'

const id = z.string().regex(/^[a-z0-9_]+$/)
const gapWordSchema = z.string().max(64).regex(/^[а-яёүөһ]+$/i)
const text = z.string().refine((value) => value.trim().length > 0)
const entry = {
  explanation: z.string().max(500).optional(),
  recording: z.strictObject({ file: z.string().regex(voiceName), text }).optional(),
  id,
  bxr: text,
  ru: text,
  tags: z.array(z.string()),
  needsReview: z.boolean().optional(),
}
const title = { id, title: text, titleBxr: text }
const scene = z.strictObject({
  explanation: z.string().max(500).optional(),
  clockHour: z.number().int().min(1).max(12).optional(),
  prompt: text, choices: z.array(id).min(3), partnerId: id.optional(),
  correct: z.array(z.boolean()).optional(),
  acceptedCount: z.number().int().positive().optional(),
})
const lesson = z.strictObject({
  ...title,
  goal: text.optional(),
  scenes: z.array(scene).optional(),
  spelling: z.record(id, text).optional(),
  kind: z.enum(['lesson', 'review']).optional(),
  vocabIds: z.array(id),
  sentenceIds: z.array(id),
  exerciseKinds: z.array(z.enum(['select', 'match', 'build'])).optional(),
})
const workshopLine = z.strictObject({ bxr: text, ru: text })
const practiceTask = z.strictObject({
  kind: z.enum(['choice', 'input']),
  prompt: text,
  options: z.array(text).optional(),
  answers: z.array(text),
  explanation: text,
})
const grammar = z.strictObject({
  id,
  topic: text.optional(),
  title: text,
  goal: text,
  source: text,
  sections: z.array(z.strictObject({
    title: text,
    text,
    examples: z.array(workshopLine).min(1),
  })).min(1),
  tasks: z.array(practiceTask).min(1),
  vocabIds: z.array(id),
  sentenceIds: z.array(id),
})
const workshop = z.strictObject({
  unitId: id,
  title: text,
  goal: text,
  theory: text,
  source: text,
  examples: z.array(workshopLine).min(1),
  dialogue: z.array(workshopLine).min(2),
  tasks: z.array(practiceTask.extend({
    kind: z.enum(['choice', 'input', 'self']),
  })).min(1),
})
const schema = z.strictObject({
  workshops: z.array(workshop).optional(),
  grammar: z.array(grammar).optional(),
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
      typingAlternatives: z.array(text).min(1).optional(),
      usageHeaders: z.array(text).min(2).max(3).optional(),
      picture: z.strictObject({
        text,
        emoji: z.string().max(32).regex(/\p{Extended_Pictographic}/u).refine(
          (value) => typeof Intl.Segmenter !== 'function' || Array.from(new Intl.Segmenter().segment(value)).length === 1,
        ),
      }).optional(),
      usageExamples: z.array(z.strictObject({ usageNote: text.optional(), grammaticalCase: text.optional(), situation: text.optional(), bxr: text, ru: text }))
        .refine((rows) => rows.every((row) =>
          Boolean(row.situation) === Boolean(rows[0].situation) &&
          Boolean(row.grammaticalCase) === Boolean(rows[0].grammaticalCase) &&
          Boolean(row.usageNote) === Boolean(rows[0].usageNote) &&
          (!row.usageNote || !row.situation) && (!row.grammaticalCase || row.situation)),
          'Все строки таблицы должны иметь одинаковые столбцы')
        .optional(),
    }),
  ),
  sentences: z.array(z.strictObject({
    ...entry,
    gapWord: gapWordSchema.optional(),
    gapAlternatives: z.array(gapWordSchema).min(1).optional(),
    ruDistractors: z.array(text).min(2).max(3).optional(),
  })),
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
    ['Грамматика', data.grammar ?? [], previous?.grammar],
    ['Практикумы', data.workshops?.map((w) => ({ id: w.unitId })) ?? [],
      previous?.workshops?.map((w) => ({ id: w.unitId }))],
  ] as const) {
    const ids = items.map((i) => i.id)
    unique(ids, name)
    for (const item of old ?? [])
      if (!ids.includes(item.id)) errors.push(name + ': нельзя удалить опубликованный ID ' + item.id)
  }
  function checkTasks(label: string, tasks: WorkshopTask[]) {
    for (const [i, task] of tasks.entries()) {
      const name = label + ' · задание ' + (i + 1)
      if (!task.answers.length) errors.push(name + ' · укажите правильный ответ')
      if (task.kind === 'choice') {
        const options = task.options ?? []
        const normalized = options.map(normalize)
        unique(normalized, name)
        if (normalized.includes('')) errors.push(name + ' · варианты не могут состоять только из знаков препинания')
        unique(task.answers, name)
        if (options.length < 2 || task.answers.some((answer) => !options.includes(answer)))
          errors.push(name + ' · проверьте варианты и отмеченные ответы')
        if (options.length && options.every((option) => task.answers.includes(option)))
          errors.push(name + ' · оставьте хотя бы один неверный вариант')
      } else {
        if (task.options) errors.push(name + ' · варианты нужны только для выбора ответа')
        if (task.kind === 'self' && task.answers.length > 1)
          errors.push(name + ' · нужен один образец ответа')
        if (task.kind === 'input') {
          const answers = task.answers.map(normalize)
          unique(answers, name)
          if (answers.includes('')) errors.push(name + ' · в ответе нужны буквы или цифры')
        }
      }
    }
  }
  for (const w of data.workshops ?? []) {
    if (!data.units.some((u) => u.id === w.unitId))
      errors.push('Практикум «' + w.title + '» · нет раздела ' + w.unitId)
    checkTasks('Практикум «' + w.title + '»', w.tasks)
  }
  for (const rule of data.grammar ?? []) {
    const label = 'Грамматика «' + rule.title + '»'
    unique(rule.vocabIds, label)
    unique(rule.sentenceIds, label)
    for (const key of rule.vocabIds)
      if (!course.vocab.has(key)) errors.push(label + ' · нет слова ' + key)
    for (const key of rule.sentenceIds)
      if (!course.sentences.has(key)) errors.push(label + ' · нет предложения ' + key)
    checkTasks(label, rule.tasks)
  }
  for (const item of [...data.vocab, ...data.sentences]) {
    if (item.recording && item.recording.text !== item.bxr)
      errors.push(item.id + ' · После изменения текста замените или уберите запись.')
  }
  for (const word of data.vocab) {
    if (word.usageHeaders && word.usageHeaders.length !== defaultUsageHeaders(word).length)
      errors.push(word.id + ' · Проверьте число заголовков в таблице примеров.')
    if (word.picture && word.picture.text !== word.bxr)
      errors.push(word.id + ' · После изменения слова проверьте картинку.')
    if (word.typingAlternatives) {
      if (!canPracticeTyping(word))
        errors.push(word.id + ' · Уберите варианты ввода. Нужны слова длиной 2–10 букв с «ү», «ө» или «һ».')
      const answers = [word.bxr, ...word.typingAlternatives].map(normalize)
      unique(answers, word.id)
      if (answers.includes('')) errors.push(word.id + ' · Введите вариант ответа без лишних знаков.')
    }
  }
  const learned = new Set<string>()
  for (const { id, bxr, ru, gapWord, gapAlternatives, ruDistractors } of data.sentences) {
    if (ruDistractors) {
      if (gapWord) errors.push(id + ' · Выберите один формат задания — пропуск или выбор перевода.')
      unique([ru, ...ruDistractors].map(normalize), id)
    }
    if (gapWord && !gapPrompt(bxr, gapWord))
      errors.push(id + ' · Для пропуска выберите одно слово, которое встречается во фразе ровно один раз.')
    if (gapAlternatives) {
      if (!gapWord) errors.push(id + ' · Для дополнительных ответов укажите слово для пропуска.')
      else unique([gapWord, ...gapAlternatives].map(normalize), id)
    }
  }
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
        if (scene.correct && (scene.correct.length !== scene.choices.length || scene.acceptedCount !== undefined))
          errors.push(name + ': проверьте отметки ответов в ситуации «' + scene.prompt + '»')
        const answers = sceneAnswers(scene)
        if (scene.clockHour && answers.length !== 1)
          errors.push(name + ': для циферблата нужен один правильный ответ')
        if (!answers.length) errors.push(name + ': отметьте правильный ответ в ситуации «' + scene.prompt + '»')
        if (answers.length === scene.choices.length)
          errors.push(name + ': оставьте хотя бы один неверный вариант в ситуации «' + scene.prompt + '»')
        if (answers.some((key) => !l.vocabIds.includes(key)))
          errors.push(name + ': добавьте ответ в словарь урока')
      }
      if (l.scenes?.length && l.exerciseKinds && !l.exerciseKinds.includes('select'))
        errors.push(name + ': включите выбор реплик')
      const tasks = generateExercises(l.id, 10, {}, course)
      for (const key of l.sentenceIds) {
        const sentence = course.sentences.get(key)
        if (sentence?.ruDistractors && !sentence.needsReview && !tasks.some((t) => t.id === 'sentence-select:' + key))
          errors.push(name + ' · Проверьте варианты перевода и доступность слов во фразе ' + key)
      }
      for (const key of Object.keys(l.spelling ?? {})) {
        if (!tasks.some((t) => t.id === 'spell:' + key))
          errors.push(name + ': проверьте пропуск в слове ' + key)
      }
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
      for (const id of fresh) {
        const first = tasks.findIndex((t) => exerciseVocabIds(t, course).includes(id))
        if (first < 0) continue
        const task = tasks[first]
        if (task.kind !== 'select' || task.vocabId !== id || task.promptLang !== 'bxr' || task.sentenceId) {
          errors.push(name + ': для знакомства со словом ' + id + ' нужен выбор перевода')
          continue
        }
        const gap = tasks.slice(first + 1).findIndex((t) => exerciseVocabIds(t, course).includes(id))
        if (gap < 2 || gap > 4)
          errors.push(
            name + ': не удалось закрепить ' + id + ' через 2–4 задания. Добавьте слова для тренировки.',
          )
      }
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

import { describe, expect, it } from 'vitest'
import { buildCourse, course, original } from '../data/course'
import { exerciseVocabIds, generateExercises } from '../data/exercises'
import { introductions } from '../features/lesson/introductions'
import { validate } from './validate'
import { sceneAnswers } from '../data/scenes'
import { parseTable, attach } from './model'
import source from '../../Уроки/Знакомство.csv?raw'

describe('Разговорный раздел', () => {
  it('начинается с приветствия, сохраняет порядок реплик и нагрузку', () => {
    const intro = course.lessons.slice(0, 6)
    expect(intro.map((l) => l.newVocabIds.length)).toEqual([5, 4, 5, 5, 0, 0])
    const firstId = intro[0].newVocabIds[0]
    expect(generateExercises(intro[0].id)[0]).toMatchObject({
      vocabId: firstId,
      prompt: course.vocab.get(firstId)?.bxr,
    })
    for (const lesson of intro) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const tasks = generateExercises(lesson.id, 10, { attempt })
        expect(tasks.length).toBeGreaterThanOrEqual(8)
        expect(tasks.length).toBeLessThanOrEqual(12)
        const scenes = tasks.flatMap((t) => (t.kind === 'select' && t.context ? [t] : []))
        expect(scenes.map((t) => t.prompt)).toEqual(lesson.scenes?.map((s) => s.prompt))
        for (const [i, task] of scenes.entries()) {
          const scene = lesson.scenes![i]
          expect(task.context?.partner).toBe(course.vocab.get(scene.partnerId ?? '')?.bxr)
          const answers = sceneAnswers(scene).map((id) => course.vocab.get(id)?.bxr)
          expect(task.answer).toBe(answers[0])
          expect(task.acceptedAnswers).toEqual(answers)
          expect(new Set(task.options).size).toBeGreaterThanOrEqual(3)
        }
      }
    }
  })
  it('перед первой проверкой каждого нового слова показывает одну карточку', () => {
    for (const lesson of course.lessons) {
      const tasks = generateExercises(lesson.id)
      const cards = introductions(course, lesson, tasks)
      const shown = new Set<string>()
      tasks.forEach((task, i) => {
        for (const item of cards[i]) {
          expect(shown.has(item.id)).toBe(false)
          shown.add(item.id)
        }
        for (const id of exerciseVocabIds(task))
          if (lesson.newVocabIds.includes(id)) expect(shown.has(id)).toBe(true)
      })
      expect(shown).toEqual(new Set(lesson.newVocabIds))
    }
  })
})
describe('Редактор', () => {
  it('проверяет реплики и не принимает неизвестные или повторные ответы', () => {
    expect(validate(original)).toEqual([])
    const data = structuredClone(original)
    data.units[0].lessons[0].scenes![0].choices = ['mendee_greet', 'mendee_greet', 'unknown']
    const issues = validate(data).join(' ')
    expect(issues).toContain('недоступная реплика')
    expect(issues).toContain('повторяется')
  })
  it('изменяет реплики только в черновике', () => {
    const data = structuredClone(original)
    data.units[0].lessons[0].scenes![0].prompt = 'Другой вопрос'
    expect(generateExercises('intro1', 10, {}, buildCourse(data))).toContainEqual(
      expect.objectContaining({ prompt: 'Другой вопрос' }),
    )
    expect(generateExercises('intro1')).not.toContainEqual(
      expect.objectContaining({ prompt: 'Другой вопрос' }),
    )
  })
  it('при импорте таблицы повторно использует совпадающие слова', () => {
    const data = structuredClone(original)
    const rows = parseTable(source)
    expect(rows[0].ru).toBe('Знакомство')
    const intro = data.units[0].lessons[0]
    const before = [...intro.vocabIds]
    attach(data, intro, 'vocab', rows.slice(1, 3))
    expect(intro.vocabIds).toEqual(before)
    expect(parseTable('"а, б","в, г"')).toEqual([{ bxr: 'а, б', ru: 'в, г' }])
  })
})

it('совмещает сборку предложений с диалогами и учитывает чекбокс', () => {
  const data = structuredClone(original)
  const lesson = data.units[0].lessons[0]
  lesson.sentenceIds = ['u3s1']
  const generate = () => generateExercises(lesson.id, 10, {}, buildCourse(data))
  const tasks = generate()
  const index = tasks.findIndex((t) => t.kind === 'build')
  expect(index).toBeGreaterThanOrEqual(0)
  expect(tasks.findIndex((t) => t.kind === 'select' && t.context)).toBeGreaterThan(index)
  expect(validate(data)).toEqual([])
  lesson.exerciseKinds = ['select', 'match']
  expect(generate().some((t) => t.kind === 'build')).toBe(false)
  expect(generate().filter((t) => t.kind === 'select' && t.context)).toHaveLength(lesson.scenes!.length)
})

it('каждая карточка ведёт к прямому переводу и повторной проверке через 2–4 задания', () => {
  const preview = buildCourse(structuredClone(original))
  for (const source of [course, preview]) {
    for (const lesson of source.lessons) {
      for (const attempt of [0, 1, 2, 7]) {
        const tasks = generateExercises(lesson.id, 10, { attempt }, source)
        const cards = introductions(source, lesson, tasks)
        expect(cards.flat()).toHaveLength(lesson.newVocabIds.length)
        cards.forEach((words, index) => {
          expect(words.length).toBeLessThanOrEqual(1)
          for (const word of words) {
            expect(tasks[index]).toMatchObject({kind:'select',promptLang:'bxr',prompt:word.bxr,vocabId:word.id})
            const gap = tasks.slice(index+1).findIndex(t => exerciseVocabIds(t,source).includes(word.id))
            expect([2,3,4], lesson.id+' '+word.id+' gap='+gap).toContain(gap)
          }
        })
      }
    }
  }
})

it('даёт ключи для первого раздела и включает обе формы благодарности', () => {
  for (const lesson of course.lessons.filter((l) => l.unitId === 'intro')) {
    for (const id of lesson.vocabIds) {
      expect(course.vocab.get(id)?.explanation, id).toBeTruthy()
    }
    for (const id of lesson.sentenceIds) expect(course.sentences.get(id)?.explanation, id).toBeTruthy()
    for (const attempt of [0, 1, 2, 3, 4]) {
      const tasks = generateExercises(lesson.id, 10, { attempt })
      const phrases = tasks.flatMap((task) => task.kind === 'build' ? [task.sentenceId] : [])
      expect(phrases.sort(), lesson.id).toEqual([...lesson.sentenceIds].sort())
    }
  }
  expect(course.lessons[0].newVocabIds).toEqual(expect.arrayContaining(['bayarla', 'hain_daa']))
})

it('проверяет, что пропуск обозначает одно целое слово из предложения', () => {
  const data = structuredClone(original)
  const sentence = data.sentences.find((s) => s.id === 'intro_thanks')!
  for (const word of ['Һай', 'юун']) {
    sentence.gapWord = word
    expect(validate(data).join()).toContain('Для пропуска')
  }
  sentence.gapWord = 'Һайн'
  sentence.bxr = 'Һайн Һайн'
  expect(validate(data).join()).toContain('Для пропуска')
})

it('принимает дополнительные ответы только для пропуска и без повторов', () => {
  const data = structuredClone(original)
  const sentence = data.sentences.find((s) => s.id === 'u2_tomorrow')!
  expect(sentence.gapAlternatives).toEqual(['Үглөө'])
  expect(validate(data)).toEqual([])
  sentence.gapAlternatives = ['үглөөдэр']
  expect(validate(data).join()).toContain('повторяется')
  sentence.gapAlternatives = ['Үглөө ямар']
  expect(validate(data).join()).toContain('gapAlternatives')
  sentence.gapAlternatives = ['Үглөө']
  delete sentence.gapWord
  expect(validate(data).join()).toContain('укажите слово для пропуска')
})

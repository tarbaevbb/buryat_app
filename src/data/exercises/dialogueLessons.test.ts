import { expect, it } from 'vitest'
import { course } from '../course'
import { choiceGroup } from './distractors'
import { generateExercises } from './generator'

it.each([
  { unit: 'u3', counts: [6, 6, 9, 7, 0] },
  { unit: 'u4', counts: [9, 9, 10, 8, 0] },
  { unit: 'u5', counts: [10, 10, 9, 10, 0] },
  { unit: 'u6', counts: [9, 9, 7, 7, 0] },
])('раздел $unit сохраняет пояснения, варианты и ключи при повторении', ({ unit, counts }) => {
  const lessons = course.lessons.filter((lesson) => lesson.unitId === unit)
  expect(lessons.map((l) => l.newVocabIds.length)).toEqual(counts)
  for (const lesson of lessons) {
    const words = lesson.vocabIds.map((id) => course.vocab.get(id)!)
    for (const word of words) {
      expect(word.needsReview).toBeFalsy()
      expect(word.explanation, word.id).toBeTruthy()
      expect(word.bxr).toMatch(/^[А-ЯЁҮӨҺ]/)
      expect(word.ru).toMatch(/^[А-ЯЁ]/)
    }
    for (const attempt of [0, 1, 2, 7]) {
      const tasks = generateExercises(lesson.id, 10, { attempt })
      const builds = tasks.filter((t) => t.kind === 'build')
      expect(builds.map((t) => t.sentenceId).sort()).toEqual([...lesson.sentenceIds].sort())
      for (const t of builds) {
        const sentence = course.sentences.get(t.sentenceId)!
        expect(sentence.explanation).toBeTruthy()
        if (t.gap) {
          expect(t.gap.prompt.replace('___', t.gap.word)).toBe(t.answer)
          continue
        }
        const group = choiceGroup(sentence)
        expect(group).toBeTruthy()
        const pool = words.filter((w) => choiceGroup(w) === group).flatMap((w) => w.bxr.split(' '))
        expect(t.tokens).toEqual(expect.arrayContaining(t.answer.split(' ')))
        expect(pool).toEqual(expect.arrayContaining(t.tokens))
      }
      for (const t of tasks) {
        if (t.kind !== 'select') continue
        const answers = t.options.filter((v) => t.acceptedAnswers?.includes(v))
        if (t.promptLang === 'ru' && ['egeshe', 'abagai', 'abzhaa'].includes(t.vocabId)) {
          expect(answers.sort()).toEqual(['Абгай', 'Абжаа', 'Эгэшэ'])
        } else expect(answers).toEqual([t.answer])
        if (t.context) expect(t.context.explanation).toBeTruthy()
      }
    }
  }
})

it('отличает родной город от города отправления даже при двух городах в условии', () => {
  const scenes = generateExercises('u3l4').filter((t) => t.kind === 'select' && t.context)
  for (const [partner, answer] of [
    ['Та хаанахибта?', 'Би Улаан-Үдынби.'],
    ['Та хаанаһаа ерээбта?', 'Би Новосибирскһээ ерээб.'],
  ]) {
    expect(scenes).toContainEqual(expect.objectContaining({
      context: expect.objectContaining({ partner }),
      answer,
      options: expect.arrayContaining(['Би Улаан-Үдынби.', 'Би Новосибирскһээ ерээб.']),
    }))
  }
})

it('в разговоре о Дарме различает имя, возраст и работу и сохраняет город на одной плитке', () => {
  const dialogue = generateExercises('u4l5').flatMap((t) =>
    t.kind === 'select' && t.context?.partner ? [[t.context.partner, t.answer]] : [],
  )
  expect(dialogue).toEqual([
    ['Ахашни хэн гэжэ нэрэтэйб?', 'Ахамни Дарма гэжэ нэрэтэй.'],
    ['Ахашни хэдытэйб?', 'Ахамни хорин табатай.'],
    ['Ахашни хаана ажалланаб?', 'Ахамни Улаан-Үдэдэ ажаллана.'],
  ])
  expect(generateExercises('u4l4').find((t) => t.id === 'build:family_work')).toMatchObject({
    tokens: expect.arrayContaining(['Улаан-Үдэдэ']),
  })
})

it('в гостях выбирает нужную часть заказа и различает любовь к блюду и к готовке', () => {
  const replies = generateExercises('u5l5').flatMap((t) =>
    t.kind === 'select' && t.context?.partner ? [[t.context.partner, t.answer]] : [],
  )
  expect(replies).toEqual([
    ['Ши юу уухабши?', 'Би хүйтэн сай уухаб.'],
    ['Ши юу эдихэбши?', 'Би хоёр бууза эдихэб.'],
    ['Энэ амтатай гү?', 'Ехэ амтатай.'],
    ['Та ямар эдеэ бэлдэхэ дуратайбта?', 'Би бууза хэхэ дуратайб.'],
  ])
  expect(generateExercises('u5l4').find((t) => t.id === 'build:u5s8')).toMatchObject({
    gap: { prompt: 'Би ___ ехэ дуратайб.', word: 'буузада' },
  })
})

it('различает начало и цель пути и меняет транспорт при смене места встречи', () => {
  const route = generateExercises('u6l3').flatMap((t) =>
    t.kind === 'select' && t.context?.partner ? [[t.context.partner, t.answer]] : [],
  )
  expect(route).toContainEqual(['Та хаанаһаа ябанабта?', 'Би вокзалһаа ябанаб.'])
  expect(route).toContainEqual(['Та хайшаа ошожо ябанабта?', 'Би гэртээ харижа ябанаб.'])
  const driver = 'Энэ автобус түмэр замай вокзал ошохо гэжэ байна.'
  for (const attempt of [0, 1, 7]) {
    const replies = generateExercises('u6l5', 10, { attempt }).flatMap((t) =>
      t.kind === 'select' && t.context?.partner === driver ? [t.answer] : [],
    )
    expect(replies).toEqual(['Трамвайгаар', 'Автобусаар'])
  }
})

it('сначала знакомит с «Он» и «Жэл», затем проверяет срок, праздник и дату', () => {
  const tasks = generateExercises('u3l3')
  const first = tasks.filter((t) => t.kind === 'select' && t.promptLang === 'bxr').map((t) => t.id)
  const start = first.indexOf('select:year_on')
  expect(start).toBeGreaterThanOrEqual(0)
  expect(first.slice(start, start + 3)).toEqual(['select:year_on', 'select:year_zhel', 'select:ta_khezee_turoobta'])
  const scenes = tasks.filter((t) => t.kind === 'select' && t.context)
  for (const [prompt, answer] of [['1994 ___', 'Он'], ['Гурбан ___', 'Жэл']]) {
    expect(scenes).toContainEqual(expect.objectContaining({
      prompt: expect.stringContaining(prompt), answer, options: expect.arrayContaining(['Он', 'Жэл']),
    }))
  }
  expect(tasks.find((t) => t.id === 'build:self_new_year')).toMatchObject({
    gap: { prompt: 'Шэнэ ___', word: 'жэл' },
  })
  expect(tasks.find((t) => t.id === 'build:self_birth_date')).toMatchObject({
    gap: { prompt: '2002 ___ майн 15-да', word: 'оной' }, relatedVocabIds: ['year_on'],
  })
})

it('различает родителей и родню в ситуациях и не противопоставляет их без контекста', () => {
  for (const attempt of [0, 1, 2, 7]) {
    const tasks = generateExercises('u4l1', 10, { attempt })
    const scenes = tasks.flatMap((t) => t.kind === 'select' && t.context ? [t.answer] : [])
    expect(scenes).toEqual(['Гэр бүлэ', 'Аба эжы', 'Түрэлхид', 'Хүгшэн аба', 'Нагаса эжы'])
    for (const t of tasks) {
      if (t.kind !== 'select' || t.context) continue
      if (t.vocabId === 'family_parents') {
        expect(t.options).not.toContain('Түрэлхид')
        expect(t.options).not.toContain('Родственники')
      }
      if (t.vocabId === 'family_relatives') {
        expect(t.options).not.toContain('Аба эжы')
        expect(t.options).not.toContain('Родители')
      }
    }
  }
})

it('принимает «Абгай», «Абжаа» и «Эгэшэ» в одном общем вопросе и в ситуации про сестру', () => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const tasks = generateExercises('u4l2', 10, { attempt })
    const reverse = tasks.filter((t) => t.kind === 'select' && t.prompt === 'Старшая сестра')
    expect(reverse).toHaveLength(1)
    const scene = tasks.find((t) => t.kind === 'select' && t.context && t.vocabId === 'egeshe')
    for (const task of [reverse[0], scene]) {
      expect(task).toMatchObject({
        acceptedAnswers: expect.arrayContaining(['Абгай', 'Абжаа', 'Эгэшэ']),
        options: expect.arrayContaining(['Абгай', 'Абжаа', 'Эгэшэ']),
      })
    }
    for (const id of ['abagai', 'egeshe', 'abzhaa']) {
      expect(tasks.slice(0, tasks.indexOf(reverse[0])).some((t) => t.id === 'select:' + id)).toBe(true)
    }
  }
})

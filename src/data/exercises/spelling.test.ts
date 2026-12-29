import { expect, it } from 'vitest'
import { course, original } from '../course'
import { generateExercises } from './generator'
import { spellingMasks } from './spelling'
import { validate } from '../../admin/validate'

it('скрывает целый звук и оставляет одинаковый пропуск в контрастных парах', () => {
  for (const [word, answer, mask] of [
    ['һүн', 'һ', '___үн'], ['хүн', 'х', '___үн'],
    ['үлэн', 'ү', '___лэн'], ['үүлэн', 'үү', '___лэн'],
    ['боро', 'о', 'бор___'], ['бороо', 'оо', 'бор___'],
    ['Үглөөнэй мэндэ', 'өө', 'Үгл___нэй мэндэ'],
  ]) {
    expect(spellingMasks(word).get(answer)).toBe(mask)
  }
  expect(spellingMasks('үүлэн').has('ү')).toBe(false)
  expect(spellingMasks('сай').has('а')).toBe(false)
})

it('во втором разделе каждый ключ восстанавливает исходное слово и имеет пояснение', () => {
  for (const lesson of course.lessons.filter((l) => l.unitId === 'u1')) {
    for (const id of lesson.vocabIds) expect(course.vocab.get(id)?.explanation, id).toBeTruthy()
    for (const id of lesson.sentenceIds) expect(course.sentences.get(id)?.explanation, id).toBeTruthy()
    for (const attempt of [0, 1, 2, 7]) {
      const tasks = generateExercises(lesson.id, 10, { attempt })
      expect(tasks.filter((t) => t.kind === 'build').map((t) => t.sentenceId)).toEqual(lesson.sentenceIds)
      for (const [id, answer] of Object.entries(lesson.spelling ?? {})) {
        const t = tasks.find((task) => task.id === 'spell:' + id)
        if (t?.kind !== 'select' || !t.spelling) throw Error(id)
        expect(t.answer.toLowerCase()).toBe(answer)
        expect(t.options.filter((option) =>
          t.spelling!.mask.replace('___', option) === course.vocab.get(id)!.bxr,
        )).toEqual([t.answer])
      }
    }
  }
})

it('редактор отклоняет пропуск, которого нет в слове', () => {
  const data = structuredClone(original)
  data.units[1].lessons[0].spelling!.huen = 'х'
  expect(validate(data).join()).toContain('проверьте пропуск в слове huen')
})

it('повторяет Һайн без второй карточки и сохраняет регистр фраз при сборке', () => {
  const lessons = course.lessons.filter((l) => l.unitId === 'u1')
  const ids = lessons.flatMap((l) => l.newVocabIds)
  expect(ids.filter((id) => id === 'hain')).toHaveLength(1)
  expect(lessons[2].vocabIds).toContain('hain')
  expect(lessons.flatMap((l) => l.vocabIds)).not.toContain('sain')
  for (const lesson of lessons) {
    for (const id of lesson.vocabIds) {
      const word = course.vocab.get(id)!
      expect(word.bxr).toMatch(/^[А-ЯЁҮӨҺ]/)
      expect(word.ru).toMatch(/^[А-ЯЁ]/)
    }
  }
  const build = generateExercises('u1l2').find((t) => t.id === 'build:u1s1')
  expect(build).toMatchObject({ answer: 'Энэ гэр.', tokens: expect.arrayContaining(['Энэ', 'гэр.']) })
  expect(generateExercises('u1l3').find((t) => t.id === 'spell:hain')).toMatchObject({
    spelling: { mask: 'Һ___н', full: 'Һайн' }, answer: 'ай',
  })
})

it('различает хлеб и муку в переводах и в сочетании «белый хлеб»', () => {
  expect(course.sentences.get('u1s4')?.bxr).toBe('Сагаан хилээмэн.')
  for (const [lesson, id, word, meaning] of [
    ['u1l4', 'talha', 'Хилээмэн', 'Хлеб'],
    ['u5l1', 'talhan', 'Талхан', 'Мука'],
  ]) {
    for (const attempt of [0, 1, 2, 7]) {
      const task = generateExercises(lesson, 10, { attempt }).find((t) => t.id === 'select:' + id)
      if (task?.kind !== 'select') throw Error(id)
      expect(task.prompt).toBe(word)
      expect(task.answer).toBe(meaning)
      expect(task.acceptedAnswers).toEqual([meaning])
    }
  }
})

import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { buildCourse, original } from '../data/course'
import { generateExercises } from '../data/exercises'
import { Editor } from './Editor'
import { validate } from './validate'

const revision = 'scene-flags-test'
const key = 'draft:' + revision

afterEach(() => {
  cleanup()
  localStorage.removeItem(key)
})

it('открывает старый черновик и сохраняет произвольные верные варианты без перестановки', () => {
  const data = structuredClone(original)
  const scene = data.units[0].lessons[0].scenes![1]
  delete scene.correct
  scene.acceptedCount = 2
  const open = () => render(<Editor initial={{ data, revision }} />)
  const box = (n: number) =>
    screen.getByLabelText<HTMLInputElement>('Правильный ответ · ситуация 2, вариант ' + n)
  const flags = () => [1, 2, 3, 4].map((n) => box(n).checked)
  open()
  expect(flags()).toEqual([true, true, false, false])
  fireEvent.click(box(1))
  fireEvent.click(box(4))
  cleanup()
  open()
  expect(flags()).toEqual([false, true, false, true])
  const saved = JSON.parse(localStorage.getItem(key)!)
  const updated = saved.units[0].lessons[0].scenes[1]
  expect(updated.choices).toEqual(scene.choices)
  expect(updated.acceptedCount).toBeUndefined()
  expect(validate(saved)).toEqual([])
  const course = buildCourse(saved)
  const answers = [1, 3].map((i) => course.vocab.get(scene.choices[i])!.bxr)
  for (const attempt of [0, 1, 2]) {
    const tasks = generateExercises('intro1', 10, { attempt }, course)
    expect(tasks.find((t) => t.id === 'intro1:scene:1')).toMatchObject({
      answer: answers[0], vocabId: scene.choices[1], acceptedAnswers: answers,
    })
  }
})

it('не позволяет сохранить ситуацию без правильных ответов или без неверных вариантов', () => {
  const data = structuredClone(original)
  const scene = data.units[0].lessons[0].scenes![0]
  scene.correct = scene.choices.map(() => false)
  expect(validate(data).join()).toContain('отметьте правильный ответ')
  scene.correct.fill(true)
  expect(validate(data).join()).toContain('оставьте хотя бы один неверный вариант')
  scene.correct = [true, false]
  expect(validate(data).join()).toContain('проверьте отметки')
})

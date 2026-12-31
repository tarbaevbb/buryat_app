import { afterEach, expect, it } from 'vitest'
import { course } from '../../data/course'
import { account } from '../../lib/accountStorage'
import { clearExamResults, examBests, recordExam } from './records'

const key = account.progress + ':exam-bests-v1'
const [first, second] = course.units

afterEach(clearExamResults)

it('читает прежние рекорды только для разделов курса с корректной оценкой', () => {
  localStorage.setItem(
    key,
    JSON.stringify({ [first.id]: 70, [second.id]: 101, unknown: 99, ['__proto__']: 91, constructor: 80 }),
  )
  expect(examBests()).toEqual({ [first.id]: 70 })
  recordExam(second.id, 100)
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ [first.id]: 70, [second.id]: 100 })
})

it('игнорирует попытки записать неизвестный раздел или недопустимую оценку', () => {
  recordExam(first.id, 0)
  for (const id of ['unknown', '__proto__', 'constructor', 'toString']) recordExam(id, 90)
  for (const score of [-1, 50.5, 101, NaN]) recordExam(first.id, score)
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ [first.id]: 0 })
})

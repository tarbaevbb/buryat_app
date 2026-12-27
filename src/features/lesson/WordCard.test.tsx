import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { course, original } from '../../data/course'
import { validate } from '../../admin/validate'
import { WordCard } from './WordCard'

afterEach(cleanup)

it('показывает таблицу только для карточки с примерами', () => {
  const { rerender } = render(<WordCard word={course.vocab.get('arba')!} />)
  const table = screen.getByRole('table', { name: /Арбан/ })
  expect(within(table).getAllByRole('row')).toHaveLength(4)
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent))
    .toEqual(['Ситуация', 'Бурятский', 'Перевод'])
  expect(within(table).getByRole('row', { name: 'Счёт подряд Арбан зургаа Шестнадцать' })).toBeTruthy()
  expect(within(table).getByRole('row', { name: 'Число отдельно Арбан зургаан Шестнадцать' })).toBeTruthy()
  expect(within(table).getByRole('row', { name: 'Количество Арбан зургаан саг Шестнадцать часов' })).toBeTruthy()

  rerender(<WordCard word={course.vocab.get('neg')!} />)
  expect(screen.queryByRole('table')).toBeNull()
})

it('редактор отклоняет примеры без перевода', () => {
  const data = structuredClone(original)
  const word = data.vocab.find((v) => v.id === 'arba')!
  word.usageExamples![0].ru = ' '
  expect(validate(data).join()).toContain('usageExamples.0.ru')
})

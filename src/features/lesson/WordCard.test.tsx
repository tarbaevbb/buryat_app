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

it('разбирает «Обогтойбта» в двух столбцах без пустой графы ситуации', () => {
  render(<WordCard word={course.vocab.get('khen_obogtoibshi')!} />)
  const table = within(screen.getByRole('table', { name: /Разбор по частям/ }))
  expect(table.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Часть', 'Значение'])
  expect(table.getAllByRole('rowheader').map((cell) => cell.textContent)).toEqual(['Обог', '-той', '-б', '-та'])
  expect(table.getByRole('row', { name: '-б Вопросительная частица' })).toBeTruthy()
})

it('показывает падеж и вопрос в одной ячейке на карточке «Он»', () => {
  render(<WordCard word={course.vocab.get('year_on')!} />)
  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('columnheader').map((cell) => cell.textContent))
    .toEqual(['Падеж и вопрос', 'Бурятский', 'Перевод'])
  expect(table.getAllByRole('rowheader')).toHaveLength(3)
  for (const name of [
    'Именительный Какой год? 1994 он 1994 год',
    'Родительный Какого года? 1994 оной 1994 года',
    'Дательно-местный В каком году? 1994 ондо В 1994 году',
  ]) expect(table.getByRole('row', { name })).toBeTruthy()
})

it('сравнивает три названия старшей сестры на карточке «Эгэшэ»', () => {
  render(<WordCard word={course.vocab.get('egeshe')!} />)
  const table = within(screen.getByRole('table'))
  expect(table.getAllByRole('columnheader').map((cell) => cell.textContent))
    .toEqual(['Слово', 'Значение', 'Особенность'])
  expect(table.getAllByRole('rowheader').map((cell) => cell.textContent))
    .toEqual(['Эгэшэ', 'Абгай', 'Абжаа'])
  expect(table.getByRole('row', { name: /Абжаа Старшая сестра .*Аге/ })).toBeTruthy()
})

it('читает заголовки из данных даже при другом ID карточки', () => {
  const word = { ...course.vocab.get('usun')!, id: 'water' }
  render(<WordCard word={word} />)
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent))
    .toEqual(['Словарная форма', 'Бурятский', 'Перевод'])
})

it('проверяет заголовки, соответствие картинки и варианты письменного ответа', () => {
  const data = structuredClone(original)
  const word = data.vocab.find((v) => v.id === 'usun')!
  word.usageHeaders = ['Слово', 'Перевод']
  word.picture!.text = 'Сай'
  word.typingAlternatives = ['УҺАН!']
  const errors = validate(data).join()
  expect(errors).toContain('число заголовков')
  expect(errors).toContain('проверьте картинку')
  expect(errors).toContain('повторяется уһан')
})

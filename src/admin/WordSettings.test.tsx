import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { original, type Content } from '../data/course'
import { Editor } from './Editor'
import { validate } from './validate'

const revision = 'word-settings-test'
const key = 'draft:' + revision

afterEach(() => {
  cleanup()
  localStorage.removeItem(key)
})

it('сохраняет заголовки и настройки тренажёра и убирает их при очистке', () => {
  const data = structuredClone(original)
  delete data.vocab.find((item) => item.id === 'ugloo')!.typingAlternatives
  render(<Editor initial={{ data, revision }} />)
  fireEvent.click(screen.getByText(/Числа и время/))
  fireEvent.click(screen.getByText(/Дни недели и планы/))
  const entry = within(screen.getAllByDisplayValue('Үглөөдэр')
    .map((el) => el.closest<HTMLElement>('.entry'))
    .find((el) => el && within(el).queryByDisplayValue('Завтра'))!)
  const edit = (label: RegExp, value: string) => fireEvent.change(entry.getByLabelText(label), { target: { value } })
  const saved = (): Content => JSON.parse(localStorage.getItem(key)!)
  const word = () => saved().vocab.find((item) => item.id === 'ugloo')!
  fireEvent.click(entry.getByText('Настройки слова'))
  edit(/Другие ответы на бурятском/, 'Үглөө')
  edit(/Эмодзи для задания/, '📅')
  fireEvent.click(entry.getByText('Добавить пример'))
  edit(/Заголовок 1/, 'Пример')
  expect(word().usageHeaders).toEqual(['Пример', 'Бурятский', 'Перевод'])
  expect(word().picture).toEqual({ text: 'Үглөөдэр', emoji: '📅' })
  expect(word().typingAlternatives).toEqual(['Үглөө'])
  fireEvent.click(entry.getByLabelText('Удалить пример 1'))
  expect(word().usageHeaders).toBeUndefined()
  edit(/Другие ответы на бурятском/, '')
  expect(word().typingAlternatives).toBeUndefined()
  expect(validate(saved(), original)).toEqual([])
  edit(/Эмодзи для задания/, '')
  expect(localStorage.getItem(key)).toBeNull()
})

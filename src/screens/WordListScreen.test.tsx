import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { useProgress } from '../store/progressStore'

function openList() {
  render(<MemoryRouter initialEntries={['/profile']}><App /></MemoryRouter>)
  fireEvent.click(screen.getByRole('link', { name: /Слабых слов.*Смотреть список/ }))
}

afterEach(() => {
  cleanup()
  useProgress.getState().clearLocal()
})

describe('Слабые слова', () => {
  it('даёт прослушать слово и пример в раскрытой карточке', () => {
    useProgress.getState().recordWord('ger', false)
    openList()
    fireEvent.click(screen.getByText('Гэр'))
    expect(screen.getByRole('button', { name: 'Послушать «Гэр»' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Послушать «Энэ гэр.»' })).toBeTruthy()
  })

  it('показывает все слова с ошибками в порядке повторения и ищет переводы', () => {
    const { recordWord } = useProgress.getState()
    recordWord('ger', false)
    recordWord('nom', false)
    recordWord('nom', false)
    recordWord('nom', true)
    recordWord('sai', true)
    recordWord('zaa', false)
    openList()
    const list = screen.getByRole('list', { name: 'Список слабых слов' })
    expect(list.children).toHaveLength(3)
    expect(list.firstElementChild?.textContent).toContain('Ном')
    expect(list.firstElementChild?.textContent).toContain('Ошибок — 2')
    expect(list.firstElementChild?.textContent).toContain('Ответов — 3')
    expect(screen.queryByText('Сай')).toBeNull()
    const search = screen.getByRole('searchbox')
    for (const value of ['ГЭР', 'дом']) {
      fireEvent.change(search, { target: { value } })
      expect(screen.getByText('Гэр')).toBeTruthy()
      expect(screen.queryByText('Ном')).toBeNull()
    }
    fireEvent.change(search, { target: { value: 'хорошо' } })
    expect(screen.getByText('Заа')).toBeTruthy()
    fireEvent.change(search, { target: { value: 'абракадабра' } })
    fireEvent.click(screen.getByText('Сбросить поиск'))
    fireEvent.click(screen.getByText('Перейти к повторению'))
    expect(screen.getByRole('heading', { name: 'Повторение' })).toBeTruthy()
    expect(screen.getByText('Ном')).toBeTruthy()
  })

  it('объясняет пустой список и возвращает в профиль', async () => {
    openList()
    expect(screen.getByText('Слабых слов пока нет')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Назад в профиль' }))
    expect(await screen.findByText('Сбросить прогресс')).toBeTruthy()
  })
})

describe('Изученные слова', () => {
  it('показывает все встречавшиеся слова без дублей и ищет по обоим языкам', () => {
    const { recordWord } = useProgress.getState()
    recordWord('nom', false)
    recordWord('ger', true)
    recordWord('ger', true)
    render(<MemoryRouter initialEntries={['/profile']}><App /></MemoryRouter>)
    fireEvent.click(screen.getByRole('link', { name: /Слов изучено 2 Смотреть список/ }))
    const list = screen.getByRole('list', { name: 'Список изученных слов' })
    expect(list.children).toHaveLength(2)
    expect(list.firstElementChild?.textContent).toContain('Гэр')
    expect(list.firstElementChild?.textContent).toContain('Без ошибок')
    expect(list.firstElementChild?.textContent).toContain('Ответов — 2')
    expect(list.lastElementChild?.textContent).toContain('Ном')
    expect(list.lastElementChild?.textContent).toContain('Ошибок — 1')
    for (const value of ['НОМ', 'книга']) {
      fireEvent.change(screen.getByRole('searchbox'), { target: { value } })
      expect(screen.getByText('Ном')).toBeTruthy()
      expect(screen.getByText('1 из 2')).toBeTruthy()
      expect(screen.queryByText('Гэр')).toBeNull()
    }
  })

  it('предлагает перейти к урокам при пустом списке', () => {
    render(<MemoryRouter initialEntries={['/profile/known-words']}><App /></MemoryRouter>)
    expect(screen.getByText('Изученных слов пока нет')).toBeTruthy()
    fireEvent.click(screen.getByText('К урокам'))
    expect(screen.getByText('Давай познакомимся')).toBeTruthy()
  })
})

it('открывает с карты только слова на сегодня и завершает подход без новых слов', () => {
  useProgress.getState().recordWord('nom', true)
  useProgress.setState(s=>({wordStats:{...s.wordStats,ger:{seen:2,errors:1,lastErrorAt:0}}}))
  render(<MemoryRouter initialEntries={['/']}><App /></MemoryRouter>)
  fireEvent.click(screen.getByText('Повторить сегодня · 1'))
  expect(screen.getByText('Гэр')).toBeTruthy()
  fireEvent.click(screen.getByText('Дом'))
  expect(screen.getByText('На сегодня всё!')).toBeTruthy()
  expect(useProgress.getState().wordStats.ger.schedule?.step).toBe(1)
})

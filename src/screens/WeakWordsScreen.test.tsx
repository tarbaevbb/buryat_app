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
    expect(list.firstElementChild?.textContent).toContain('ном')
    expect(list.firstElementChild?.textContent).toContain('Ошибок — 2')
    expect(list.firstElementChild?.textContent).toContain('Ответов — 3')
    expect(screen.queryByText('сай')).toBeNull()
    const search = screen.getByRole('searchbox')
    for (const value of ['ГЭР', 'дом']) {
      fireEvent.change(search, { target: { value } })
      expect(screen.getByText('гэр')).toBeTruthy()
      expect(screen.queryByText('ном')).toBeNull()
    }
    fireEvent.change(search, { target: { value: 'хорошо' } })
    expect(screen.getByText('заа')).toBeTruthy()
    fireEvent.change(search, { target: { value: 'абракадабра' } })
    fireEvent.click(screen.getByText('Сбросить поиск'))
    fireEvent.click(screen.getByText('Перейти к повторению'))
    expect(screen.getByRole('heading', { name: 'Повторение' })).toBeTruthy()
    expect(screen.getByText('ном')).toBeTruthy()
  })

  it('объясняет пустой список и возвращает в профиль', async () => {
    openList()
    expect(screen.getByText('Слабых слов пока нет')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Назад в профиль' }))
    expect(await screen.findByText('Сбросить прогресс')).toBeTruthy()
  })
})

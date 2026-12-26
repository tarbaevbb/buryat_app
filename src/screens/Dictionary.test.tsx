import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useProgress } from '../store/progressStore'
import { account, storageKeys } from '../lib/accountStorage'
import { clearFavorites, readFavorites } from '../lib/favorites'
import { WordListScreen } from './WordListScreen'
import { ReviewScreen } from './ReviewScreen'

vi.mock('../lib/feedback', () => ({ feedback: vi.fn(), primeFeedback: vi.fn() }))
vi.mock('../hooks/useAwardLesson', () => ({ useAwardReview: () => vi.fn() }))

function open(path = '/profile/known-words') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/profile/known-words" element={<WordListScreen kind="known" />} />
        <Route path="/profile/weak-words" element={<WordListScreen kind="weak" />} />
        <Route path="/review" element={<ReviewScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  const { recordWord } = useProgress.getState()
  recordWord('ger', false)
  recordWord('ger', true)
  recordWord('sai', true)
  recordWord('nom', true)
})

afterEach(() => {
  cleanup()
  clearFavorites()
  useProgress.getState().clearLocal()
})

it('показывает словарную карточку с переводом, статистикой и примерами из курса', () => {
  open()
  fireEvent.click(screen.getByText('сай'))
  expect(screen.getByText('Существительное')).toBeTruthy()
  expect(screen.getByText('Би сай уунаб.')).toBeTruthy()
  expect(screen.queryByText('Сайн байна!')).toBeNull()
  fireEvent.click(screen.getByText('гэр'))
  expect(screen.queryByText('Би сай уунаб.')).toBeNull()
  expect(screen.getByText('Энэ гэр.')).toBeTruthy()
  expect(screen.getByText('Это дом.')).toBeTruthy()
  expect(screen.getByText('Верных ответов — 1 из 2')).toBeTruthy()
  fireEvent.click(screen.getByText('Потренировать слово'))
  expect(screen.getByText('1 из 1')).toBeTruthy()
  expect(screen.getByText('гэр')).toBeTruthy()
  fireEvent.click(screen.getByText('дом'))
  expect(screen.getByText('Повторение завершено')).toBeTruthy()
  fireEvent.click(screen.getByText('К списку слов'))
  expect(screen.getByText('Изученные слова')).toBeTruthy()
})

it('хранит избранное отдельно для текущего аккаунта и тренирует его на обоих экранах', () => {
  localStorage.setItem(storageKeys(998877).progress + ':favorites', '["nom"]')
  open('/profile/weak-words')
  fireEvent.click(screen.getByRole('button', { name: 'Добавить в избранное гэр' }))
  expect(readFavorites()).toEqual(new Set(['ger']))
  cleanup()
  open()
  fireEvent.click(screen.getByText('Избранное · 1'))
  expect(screen.queryByText('ном')).toBeNull()
  fireEvent.click(screen.getByText('Повторить избранное'))
  expect(screen.getByText('1 из 1')).toBeTruthy()
  expect(screen.getByText('гэр')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Назад к словам' }))
  fireEvent.click(screen.getByRole('button', { name: 'Убрать из избранного гэр' }))
  expect(readFavorites().size).toBe(0)
  expect(localStorage.getItem(storageKeys(998877).progress + ':favorites')).toBe('["nom"]')
  localStorage.removeItem(storageKeys(998877).progress + ':favorites')
})

it('повторяет только явно выбранные слова, сохраняя выбор при поиске', () => {
  open()
  fireEvent.click(screen.getByText('Выбрать'))
  fireEvent.click(screen.getByText('гэр'))
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'чай' } })
  fireEvent.click(screen.getByText('сай'))
  fireEvent.click(screen.getByText('Повторить выбранные · 2'))
  expect(screen.getByText('1 из 2')).toBeTruthy()
  fireEvent.click(screen.getByText('дом'))
  expect(screen.getByText('2 из 2')).toBeTruthy()
  expect(screen.getByText('сай')).toBeTruthy()
  fireEvent.click(screen.getByText('чай'))
  expect(screen.getByText('Повторение завершено')).toBeTruthy()
  expect(useProgress.getState().wordStats.nom.seen).toBe(1)
})

it('не добавляет неизвестное, ещё не изученное или дублирующееся слово из адреса', () => {
  open('/review?list=selected&words=unknown,ger,ger,zaa')
  expect(screen.getByText('1 из 1')).toBeTruthy()
  expect(screen.getByText('гэр')).toBeTruthy()
})

it('переживает повреждённое хранилище и позволяет начать список заново', () => {
  localStorage.setItem(account.progress + ':favorites', 'broken')
  open()
  expect(within(screen.getByRole('main')).getByText('Избранное · 0')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Добавить в избранное ном' }))
  expect(readFavorites()).toEqual(new Set(['nom']))
  clearFavorites()
  expect(readFavorites().size).toBe(0)
})

import { afterEach, it, expect, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useProgress } from '../store/progressStore'
import { course } from '../data/course'
import App from '../App'

vi.mock('../lib/feedback', () => ({ feedback: vi.fn(), primeFeedback: vi.fn() }))
afterEach(() => {
  cleanup()
  useProgress.getState().clearLocal()
})

it('сохраняет цель, ведёт в первый урок и позволяет изменить выбор', () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByText('40 XP'))
  fireEvent.click(screen.getByText('Начать первый урок'))
  expect(screen.getByText('Запомнил')).toBeTruthy()
  expect(useProgress.getState().dailyGoal).toBe(40)
  cleanup()
  render(
    <MemoryRouter initialEntries={['/profile']}>
      <App />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByText('Изменить цель'))
  fireEvent.click(screen.getByText('10 XP'))
  fireEvent.click(screen.getByText('Сохранить цель'))
  expect(useProgress.getState().dailyGoal).toBe(10)
})

it('закрывает обновление после обратного перевода без награды за второй проход', () => {
  const lesson = course.lessons[0]
  const words = lesson.newVocabIds.slice(1).map((id) => course.vocab.get(id)!)
  const previous = {
    lessonId: lesson.id,
    score: 90,
    accuracy: 90,
    xp: 18,
    completedAt: 10,
    material: { version: 'abc', words: lesson.newVocabIds.slice(0, 1) },
  }
  useProgress.setState({ lessons: { [lesson.id]: previous }, xp: 18, streak: 3, dailyGoal: 20 })
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  expect(screen.getByText(`Новых слов в пройденных уроках · ${words.length}`)).toBeTruthy()
  fireEvent.click(screen.getByText('Изучить новые слова'))
  for (const word of words) {
    fireEvent.click(screen.getByText('Запомнил'))
    fireEvent.click(screen.getByText(word.ru))
    fireEvent.click(screen.getByText('Дальше'))
  }
  for (const [i, word] of words.entries()) {
    fireEvent.click(screen.getByText(word.bxr))
    fireEvent.click(screen.getByText(i === words.length - 1 ? 'Завершить' : 'Дальше'))
  }
  fireEvent.click(screen.getByText('К урокам'))
  expect(screen.queryByText('Изучить новые слова')).toBeNull()
  const progress = useProgress.getState()
  expect(progress).toMatchObject({
    xp: 18,
    streak: 3,
    lessons: { intro1: { score: 90, completedAt: 10, xp: 18 } },
    pendingLessons: [],
  })
  expect(Object.keys(progress.wordStats)).toEqual(words.map((w) => w.id))
})

it('показывает отметку до последнего задания и сохраняет прежние результаты даже при ошибке', () => {
  const intro1 = { lessonId: 'intro1', score: 90, accuracy: 85, xp: 18, completedAt: 42 }
  useProgress.setState({ lessons: { intro1 }, xp: 18, hearts: 12, streak: 4, dailyGoal: 20 })
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  expect(screen.getAllByText('Обновлён')).toHaveLength(1)
  tap(/Пройти обновлённые задания/)
  tap('Запомнил')
  tap('До свидания')
  tap('Спасибо / Хорошо')
  tap('Дальше')
  tap('К урокам')
  expect(screen.getByText('Обновлён')).toBeTruthy()
  tap(/Пройти обновлённые задания/)
  tap('Запомнил')
  tap('Спасибо / Хорошо')
  tap('Дальше')
  tap('Сайн')
  tap('байна!')
  tap('Проверить')
  tap('Дальше')
  tap('Һайн даа')
  tap('Завершить')
  tap('К урокам')
  expect(screen.queryByText('Обновлён')).toBeNull()
  expect(screen.queryByText('Изучить новые слова')).toBeNull()
  expect(useProgress.getState()).toMatchObject({
    lessons: { intro1: { ...intro1, material: { exerciseVersion: 2 } } },
    xp: 18,
    hearts: 12,
    streak: 4,
    pendingLessons: [],
    pendingReviews: [],
  })
})

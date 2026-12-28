import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

// В тестах Telegram SDK нет — это ожидаемый сценарий (mock-режим).
vi.stubGlobal('Telegram', undefined)

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

afterEach(cleanup)

describe('App', () => {
  it('рендерит карту обучения на главной', () => {
    renderAt('/')
    expect(screen.getByText('Буряад хэлэн')).toBeTruthy()
    expect(screen.getByText('Рассказываю о себе')).toBeTruthy()
    expect(screen.getByText('Учиться')).toBeTruthy()
  })

  it('показывает все разделы курса', () => {
    renderAt('/')
    for (const title of [
      'Давай познакомимся',
      'Рассказываю о себе',
      'Первые слова, буквы и фонетика',
      'Числа и время',
      'Семья и люди',
      'Еда и быт',
    ]) {
      expect(screen.getByText(title)).toBeTruthy()
    }
  })

  it('рендерит экран профиля', () => {
    renderAt('/profile')
    expect(screen.getByText('Сбросить прогресс')).toBeTruthy()
    expect(screen.getByText('Активность (14 дней)')).toBeTruthy()
  })

  it('рендерит рейтинг и повторение', () => {
    renderAt('/leaderboard')
    expect(screen.getByText('Рейтинг недели')).toBeTruthy()
    cleanup()
    renderAt('/review')
    expect(screen.getByText('Повторение')).toBeTruthy()
  })

  it('неизвестный маршрут ведёт на главную', () => {
    renderAt('/такого-нет')
    expect(screen.getByText('Учиться')).toBeTruthy()
  })
})

it('открывает повторение из кнопки Telegram Web App', () => {
  window.history.replaceState(null, '', '/?startapp=review')
  try {
    renderAt('/')
    expect(screen.getByText('Повторение')).toBeTruthy()
  } finally {
    window.history.replaceState(null, '', '/')
  }
})

it('после вводного раздела открывает один новый урок даже при старых результатах дальше по карте', async () => {
  const { useProgress } = await import('./store/progressStore')
  const { course } = await import('./data/course')
  const intro = course.units[0].lessonIds
  useProgress.getState().clearLocal()
  try {
    for (const id of [...intro, 'u3l1']) {
      useProgress.getState().awardLesson({ lessonId:id, score:100, accuracy:100, xp:20 })
    }
    const {container} = renderAt('/')
    const unlocked = Array.from(container.querySelectorAll('main button[aria-label^="Урок "]:not(:disabled)'))
    expect(unlocked).toHaveLength(intro.length + 2)
    expect(unlocked[intro.length].getAttribute('aria-label')).toContain(course.lessons[intro.length].title)
  } finally {
    cleanup()
    useProgress.getState().clearLocal()
  }
})

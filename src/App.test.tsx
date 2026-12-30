import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { useSession } from './store/sessionStore'
import { useProgress } from './store/progressStore'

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

it('после завершения прерванного урока возвращает карту к его кнопке', () => {
  // В jsdom нет раскладки. Задаём размеры карты и положение нужного урока.
  const height = vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(600)
  const nodeHeight = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100)
  const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.querySelector('[aria-label^="Урок 1: Семья"]') ? 4200 : 0
  })
  useProgress.getState().clearLocal()
  try {
    renderAt('/lesson/u4l1')
    fireEvent.click(screen.getByText('Запомнил'))
    fireEvent.click(screen.getByLabelText('Выйти из урока'))
    fireEvent.click(screen.getByText('Выйти'))
    expect(screen.getByRole('main').scrollTop).toBe(0)

    fireEvent.click(screen.getByText('Продолжить урок →'))
    fireEvent.click(screen.getByText('Продолжить'))
    act(() => {
      const session = useSession.getState()
      for (const task of session.exercises) {
        session.submitCorrect([task.id])
        session.next()
      }
    })
    fireEvent.click(screen.getByText('Продолжить'))
    expect(screen.queryByText('Продолжить урок →')).toBeNull()
    expect(screen.getByRole('main').scrollTop).toBe(3950)
  } finally {
    top.mockRestore()
    nodeHeight.mockRestore()
    height.mockRestore()
    cleanup()
    useProgress.getState().clearLocal()
  }
})

it('после вводного раздела открывает один новый урок даже при старых результатах дальше по карте', async () => {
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

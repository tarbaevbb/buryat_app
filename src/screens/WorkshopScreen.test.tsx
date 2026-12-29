import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { course, original } from '../data/course'
import { isAccepted, readWorkshop } from '../features/workshops/progress'
import { useProgress } from '../store/progressStore'

const list = original.workshops!
const intro = list[0]
const click = (name: string | RegExp) => fireEvent.click(screen.getByText(name))
function open(path = '/language-practice') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

afterEach(() => {
  cleanup()
  useProgress.getState().clearLocal()
})

it('даёт по практикуму на каждый раздел с ключами и пояснениями', () => {
  expect(list.map((w) => w.unitId)).toEqual(course.units.map((u) => u.id))
  for (const w of list) {
    expect(w.tasks).toHaveLength(10)
    expect(w.tasks.at(-1)?.kind).toBe('self')
    for (const t of w.tasks) {
      expect(t.explanation.trim()).toBeTruthy()
      expect(t.answers.length).toBeGreaterThan(0)
      if (t.kind === 'input') {
        for (const a of t.answers) expect(isAccepted(t, a.toUpperCase() + '!')).toBe(true)
      }
      if (t.kind === 'choice') {
        for (const a of t.answers) expect(t.options).toContain(a)
      }
    }
  }
})

it('открывает все темы, продолжает с места остановки и повторяет только трудные задания', () => {
  open()
  const before = useProgress.getState()
  click('Тематические практикумы')
  for (const item of list) expect(screen.getByText(item.title)).toBeTruthy()
  click(intro.title)
  expect(screen.queryByText(intro.dialogue[0].ru)).toBeNull()
  click('Показать перевод')
  expect(screen.getByText(intro.dialogue[0].ru)).toBeTruthy()
  click('Начать практикум')
  click(/Показать ответ и/)
  expect(screen.getByText(intro.tasks[0].explanation)).toBeTruthy()
  cleanup()
  open('/language-practice/workshops/intro')
  click('Продолжить')
  for (const [i, task] of intro.tasks.entries()) {
    if (!i) continue
    if (task.kind === 'self') {
      click('Показать пример')
      click('Получилось')
    } else {
      if (task.kind === 'input') {
        fireEvent.change(screen.getByRole('textbox'), {
          target: { value: task.answers[0].toUpperCase() },
        })
      } else click(task.answers[0])
      click('Проверить')
      expect(screen.getByText('Верно!')).toBeTruthy()
    }
    click(i === 9 ? 'К результатам' : 'Дальше')
  }
  expect(readWorkshop(intro).best).toBe(9)
  click(/Повторить сложные/)
  click(intro.tasks[0].answers[0])
  click('Проверить')
  click('К результатам')
  expect(readWorkshop(intro).best).toBe(10)
  expect(readWorkshop({ ...intro, tasks: intro.tasks.slice().reverse() }).best).toBeNull()
  expect(useProgress.getState()).toBe(before)
  cleanup()
  useProgress.getState().clearLocal()
  expect(readWorkshop(intro).best).toBeNull()
})

it.each(list)('проходит «$title» от начала до конца', (workshop) => {
  open('/language-practice/workshops/' + workshop.unitId)
  click('Начать практикум')
  workshop.tasks.forEach((task, i) => {
    if (task.kind === 'self') {
      click('Показать пример')
      click('Получилось')
    } else {
      if (task.kind === 'choice') {
        fireEvent.click(screen.getByRole('button', { name: task.answers[0] }))
      } else {
        fireEvent.change(screen.getByRole('textbox'), {
          target: { value: task.answers.at(-1)!.toUpperCase() },
        })
      }
      click('Проверить')
      expect(screen.getByText('Верно!')).toBeTruthy()
    }
    click(i === workshop.tasks.length - 1 ? 'К результатам' : 'Дальше')
  })
  expect(readWorkshop(workshop).best).toBe(workshop.tasks.length)
})

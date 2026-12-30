import { afterEach, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../App'
import { original } from '../data/course'
import { grammar, groupTopics, topics } from '../features/grammar/catalog'
import { isAccepted, readPractice } from '../features/practice/progress'
import { useProgress } from '../store/progressStore'
import { useSession } from '../store/sessionStore'
import { tg } from '../telegram/init'

function open(path = '/') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByText(name))

afterEach(() => {
  cleanup()
  useProgress.getState().clearLocal()
})

it('объединяет уроки только по общей теме, даже если заголовки совпадают', () => {
  const first = grammar[0]
  const second = { ...first, id: 'second' }
  const third = { ...first, id: 'third', topic: first.title }
  const fourth = { ...third, id: 'fourth' }
  expect(groupTopics([first, second, third, fourth])).toEqual([[first], [second], [third, fourth]])
})

it('показывает все темы с карты, ищет по примеру и возвращает к выбранному падежу', () => {
  open()
  click('Грамматика')
  expect(topics).toHaveLength(15)
  expect(grammar).toHaveLength(21)
  const cases = screen.getByText('Падежи').closest('details')!
  expect(cases.open).toBe(false)
  click('Падежи')
  expect(cases.open).toBe(true)
  expect(screen.getAllByRole('link')).toHaveLength(21)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'һҮтЭй' } })
  click('Совместный падеж')
  expect(screen.getByText('Хэнтэй?', { exact: false })).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Назад'))
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('һҮтЭй')
  expect(screen.getByRole('link', { name: /Совместный падеж/ })).toBeTruthy()
})

it.each(grammar)('проверяет все ключи урока «$title» и сохраняет результат отдельно', (lesson) => {
  open('/grammar/' + lesson.id)
  const previous = useProgress.getState()
  expect(screen.getAllByRole('table')).toHaveLength(lesson.sections.length)
  expect(lesson.source.trim()).toBeTruthy()
  expect(lesson.tasks).toHaveLength(5)
  expect(new Set(lesson.tasks.map((t) => t.kind))).toEqual(new Set(['choice', 'input']))
  click('К упражнениям')
  for (const [index, task] of lesson.tasks.entries()) {
    if (task.kind === 'input') {
      expect(task.prompt).toContain('___')
      for (const key of task.answers) expect(isAccepted(task, key.toUpperCase())).toBe(true)
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: task.answers[0].toUpperCase() },
      })
    } else {
      fireEvent.click(screen.getByRole('button', { name: task.answers[0] }))
    }
    click('Проверить')
    expect(screen.getByText('Верно!')).toBeTruthy()
    expect(screen.getByText(task.explanation)).toBeTruthy()
    click(index === 4 ? 'К результатам' : 'Дальше')
  }
  expect(readPractice(lesson).best).toBe(5)
  expect(readPractice(original.workshops![0]).best).toBeNull()
  expect(useProgress.getState()).toBe(previous)
})

it('повторяет только ошибки и подсказки, учитывает изменения заданий и сброс профиля', () => {
  const rule = grammar[0]
  open('/grammar/' + rule.id)
  click('К упражнениям')
  click(/Показать ответ и/)
  cleanup()
  open('/grammar/' + rule.id)
  click('Продолжить')
  const wrong = rule.tasks[1].options!.find((o) => !rule.tasks[1].answers.includes(o))!
  click(wrong)
  click('Проверить')
  click('Дальше')
  for (const t of rule.tasks.slice(2)) {
    if (t.kind === 'choice') click(t.answers[0])
    else fireEvent.change(screen.getByRole('textbox'), { target: { value: t.answers[0] } })
    click('Проверить')
    click(t === rule.tasks.at(-1) ? 'К результатам' : 'Дальше')
  }
  expect(readPractice(rule).best).toBe(3)
  click('Повторить сложные задания · 2')
  expect(readPractice(rule).marks).toEqual([null, null, 'correct', 'correct', 'correct'])
  expect(readPractice({ ...rule, tasks: rule.tasks.slice().reverse() }).best).toBeNull()
  cleanup()
  useProgress.getState().clearLocal()
  expect(readPractice(rule).best).toBeNull()
})

it('открывает правило с карточки, возвращает к той же попытке и сохраняет набранное слово', () => {
  open('/lesson/u5l3')
  const session = useSession.getState()
  const initial = screen.getByRole('main').textContent
  const enabled = tg().MainButton.isVisible
  fireEvent.click(screen.getAllByRole('link', { name: /Изучить правило/ })[0])
  const dialog = within(screen.getByRole('dialog'))
  expect(tg().MainButton.isVisible).toBe(false)
  fireEvent.click(dialog.getByLabelText('Назад'))
  expect(tg().MainButton.isVisible).toBe(enabled)
  expect(screen.getByRole('main').textContent).toBe(initial)
  const index = session.exercises.findIndex(
    (t) => t.kind === 'build' && t.sentenceId === 'food_windows',
  )
  expect(index).toBeGreaterThanOrEqual(0)
  act(() => useSession.setState({ index }))
  while (screen.queryByText('Запомнил')) click('Запомнил')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'хэд' } })
  fireEvent.click(screen.getByRole('link', { name: 'Изучить правило «Гармония гласных»' }))
  const overlay = within(screen.getByRole('dialog'))
  fireEvent.click(overlay.getByText('К упражнениям'))
  fireEvent.click(overlay.getByText('К правилу'))
  fireEvent.click(overlay.getByText('К заданию'))
  fireEvent.click(overlay.getByLabelText('Назад'))
  expect(useSession.getState().attemptId).toBe(session.attemptId)
  expect(useSession.getState().index).toBe(index)
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('хэд')
})

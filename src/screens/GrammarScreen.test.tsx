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
  expect(topics).toHaveLength(19)
  expect(grammar).toHaveLength(35)
  const cases = screen.getByText('Падежи').closest('details')!
  expect(cases.open).toBe(false)
  click('Падежи')
  expect(cases.open).toBe(true)
  click('Новости для родителей')
  click('Как проходит мой день дома')
  click('A2 · Повседневные разговоры')
  click('B1 · Рассказы и решения')
  expect(screen.getAllByRole('link')).toHaveLength(grammar.length)
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'һҮтЭй' } })
  click('Совместный падеж')
  expect(screen.getByText('Хэнтэй?', { exact: false })).toBeTruthy()
  fireEvent.click(screen.getByLabelText('Назад'))
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('һҮтЭй')
  expect(screen.getByRole('link', { name: /Совместный падеж/ })).toBeTruthy()
})

it.each([
  ['Новости для родителей', 'Что нового?', 'дҮҮргээб', 'дүүргэжэ байнаб'],
  ['Как проходит мой день дома', 'Обычно и сейчас', 'хэдэгБИ', 'хэжэ байнаб'],
])('находит тему «%s» по примеру и различает ответы при смене ситуации', (topic, title, first, next) => {
  open('/grammar')
  fireEvent.change(screen.getByRole('textbox'), { target: { value: first } })
  const group = screen.getByText(topic).closest('details')!
  expect(group.open).toBe(true)
  fireEvent.click(within(group).getByText(title))
  const lesson = grammar.find((item) => item.title === title)!
  expect(screen.getByText(lesson.goal)).toBeTruthy()
  expect(lesson.tasks.map((t) => t.kind)).toEqual(['choice', 'choice', 'input', 'input', 'input'])
  const [, , originalTask, changedTask] = lesson.tasks
  expect(isAccepted(originalTask, first)).toBe(true)
  expect(isAccepted(originalTask, next)).toBe(false)
  expect(isAccepted(changedTask, first)).toBe(false)
  expect(isAccepted(changedTask, next)).toBe(true)
})

it('связывает разбор пути домой с карточкой и проверяет обе части сказуемого', () => {
  const news = grammar.find((g) => g.id === 'family_news')!
  const card = original.vocab.find((v) => v.id === 'city_home')!
  const parts = card.usageExamples!
  expect(parts.map((part) => part.bxr).join(' ').toLowerCase() + '.').toBe(card.bxr.toLowerCase())
  expect(news.sections.map((s) => s.examples)).toContainEqual(parts)
  const finish = news.tasks[4]
  expect(finish.prompt).toContain('Би ажалаа дүүргээб. Би гэртээ ___.')
  expect(isAccepted(finish, 'харижа ябанаб')).toBe(true)
  expect(isAccepted(finish, 'ябанаб')).toBe(false)
})

it('при смене говорящего на брата проверяет форму глагола без частицы первого лица', () => {
  const home = grammar.find((g) => g.id === 'home_routine')!
  const [, , , self, brother] = home.tasks
  expect(brother.prompt).toContain('Ахамни бууза ___.')
  expect(isAccepted(self, 'хэжэ байна')).toBe(false)
  expect(isAccepted(brother, 'хэжэ байна')).toBe(true)
  expect(isAccepted(brother, 'хэжэ байнаб')).toBe(false)
  expect(isAccepted(brother, 'хэдэг')).toBe(false)
  expect(isAccepted(brother, 'Ахамни')).toBe(false)
})

it.each(grammar)('проверяет все ключи урока «$title» и сохраняет результат отдельно', (lesson) => {
  open('/grammar/' + lesson.id)
  const previous = useProgress.getState()
  expect(screen.getAllByRole('table')).toHaveLength(lesson.sections.length)
  expect(lesson.source.trim()).toBeTruthy()
  expect(lesson.tasks).toHaveLength(5)
  const kinds = new Set(['choice', 'input'])
  if (/^(a2|b1)_/.test(lesson.id)) kinds.add('self')
  expect(new Set(lesson.tasks.map((t) => t.kind))).toEqual(kinds)
  click('К упражнениям')
  for (const [index, task] of lesson.tasks.entries()) {
    if (task.kind === 'input') {
      expect(task.prompt).toContain('___')
      for (const key of task.answers) expect(isAccepted(task, key.toUpperCase())).toBe(true)
      fireEvent.change(screen.getByRole('textbox'), {
        target: { value: task.answers[0].toUpperCase() },
      })
    } else if (task.kind === 'self') {
      click('Показать пример')
      expect(screen.getByRole('status').textContent).toContain(task.answers[0])
      click('Получилось')
    } else {
      fireEvent.click(screen.getByRole('button', { name: task.answers[0] }))
    }
    if (task.kind !== 'self') {
      click('Проверить')
      expect(screen.getByText('Верно!')).toBeTruthy()
    }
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

it.each([
  ['u6l3', 'city_home', 'Что нового?'],
  ['u5l4', 'food_like_cooking', 'Обычно и сейчас'],
])('открывает урок по ссылке из %s и возвращает к исходной карточке', (id, vocabId, title) => {
  open('/lesson/' + id)
  const session = useSession.getState()
  const index = session.exercises.findIndex((t) => t.kind === 'select' && t.vocabId === vocabId)
  expect(index).toBeGreaterThanOrEqual(0)
  act(() => useSession.setState({ index }))
  const initial = screen.getByRole('main').textContent
  fireEvent.click(screen.getByRole('link', { name: 'Изучить правило «' + title + '»' }))
  const dialog = within(screen.getByRole('dialog'))
  expect(dialog.getByRole('heading', { name: title, level: 1 })).toBeTruthy()
  fireEvent.click(dialog.getByLabelText('Назад'))
  expect(useSession.getState().attemptId).toBe(session.attemptId)
  expect(useSession.getState().index).toBe(index)
  expect(screen.getByRole('main').textContent).toBe(initial)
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

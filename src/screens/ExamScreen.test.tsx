import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useProgress } from '../store/progressStore'
import { course } from '../data/course'
import { clearExamResults, examBests, recordExam } from '../features/exam/records'
import { examQuestions, practiceQuestions, topics } from '../features/exam/questions'
import { ExamScreen, LanguagePracticeScreen } from './ExamScreen'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  clearExamResults()
  useProgress.getState().clearLocal()
})
function renderExam(unitId = 'intro') {
  render(
    <MemoryRouter initialEntries={['/exam/' + unitId]}>
      <Routes>
        <Route path="/" element={<div>Карта</div>} />
        <Route path="/exam/:unitId" element={<ExamScreen />} />
      </Routes>
    </MemoryRouter>,
  )
}
it('не открывает экзамен по прямой ссылке до завершения раздела', () => {
  renderExam()
  expect(screen.getByText('Карта')).toBeTruthy()
})
it('возвращает на карту по ссылке на неизвестный раздел', () => {
  renderExam('constructor')
  expect(screen.getByText('Карта')).toBeTruthy()
})
it('даёт пересдачу, показывает рекомендации и сохраняет лучший результат отдельно от XP', () => {
  vi.spyOn(Date, 'now').mockReturnValue(12345)
  const unit = course.units[0]
  useProgress.setState({
    lessons: Object.fromEntries(
      unit.lessonIds.map((lessonId) => [
        lessonId,
        { lessonId, score: 100, accuracy: 100, xp: 20, completedAt: 1 },
      ]),
    ),
  })
  const progress = useProgress.getState()
  const tasks = examQuestions(unit, 12345)
  renderExam()
  tasks.forEach((task, i) => {
    const choice = i === 0 ? task.options!.find((o) => o !== task.answer)! : task.answer
    fireEvent.click(screen.getByText(choice))
    fireEvent.click(screen.getByText(i === tasks.length - 1 ? 'К результатам' : 'Дальше'))
  })
  expect(screen.getByText('🥈 Серебро')).toBeTruthy()
  expect(screen.getByRole('link').getAttribute('href')).toBe('/lesson/' + tasks[0].lessonId)
  expect(examBests()[unit.id]).toBe(92)
  recordExam(unit.id, 0)
  expect(examBests()[unit.id]).toBe(92)
  expect(useProgress.getState()).toBe(progress)
  fireEvent.click(screen.getByText('Пересдать'))
  expect(screen.getByText('Задание 1 из 12')).toBeTruthy()
})
it('вводит буквы с клавиатуры и проверяет написание без учёта регистра', () => {
  vi.spyOn(Date, 'now').mockReturnValue(859)
  render(
    <MemoryRouter>
      <LanguagePracticeScreen />
    </MemoryRouter>,
  )
  fireEvent.click(screen.getByText(topics.typing))
  const input = screen.getByRole('textbox') as HTMLInputElement
  fireEvent.change(input, { target: { value: 'гл' } })
  input.setSelectionRange(0, 0)
  fireEvent.click(screen.getByText('ү'))
  expect(input.value).toBe('үгл')
  const answer = practiceQuestions('typing', 859)[0].answer
  fireEvent.change(input, { target: { value: answer.toUpperCase() } })
  fireEvent.click(screen.getByText('Проверить'))
  expect(screen.getByText('Верно!')).toBeTruthy()
})

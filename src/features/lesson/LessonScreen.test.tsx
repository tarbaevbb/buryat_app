import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { LearnPathScreen } from '../../screens/LearnPathScreen'
import { ExamScreen } from '../../screens/ExamScreen'
import { course } from '../../data/course'
import { readCheckpoint } from './checkpoint'
import { startTransition } from 'react'
import { tg } from '../../telegram/init'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LessonScreen } from './LessonScreen'
import { useSession } from '../../store/sessionStore'
import { useProgress } from '../../store/progressStore'

vi.mock('../../lib/feedback', () => ({ feedback: vi.fn(), primeFeedback: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ isCloudEnabled: true }))
vi.mock('../../hooks/useCloudAuth', () => ({ flushProgress: vi.fn() }))
vi.mock('../../lib/accountStorage', () => ({ account: { owner: 1, progress: 'test-progress' } }))

afterEach(() => {
  cleanup()
  useProgress.getState().clearLocal()
})

it('карточка знакомства не расходует попытку, а повторные ошибки портят одно задание', () => {
  render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  fireEvent.click(screen.getByText('Запомнил'))
  expect(useSession.getState()).toMatchObject({ index: 0, firstTry: 0, results: [], mistakes: 0 })
  expect(useProgress.getState().totalExercises).toBe(0)
  const first = useSession.getState().exercises[0]
  if (first.kind !== 'select') throw Error('Ожидался выбор перевода')
  for (const wrong of first.options.filter((item) => item !== first.answer).slice(0, 2)) {
    fireEvent.click(screen.getByText(wrong))
  }
  fireEvent.click(screen.getByText(first.answer))
  expect(useSession.getState()).toMatchObject({ firstTry: 0, mistakes: 2, phase: 'checked' })
  expect(useProgress.getState()).toMatchObject({ totalExercises: 1, totalMistakes: 1 })
  fireEvent.click(screen.getByText('Продолжить'))
  expect(useSession.getState()).toMatchObject({ index: 1, hadError: false })
})

it('итог урока заменяет оценку XP подтверждённой наградой именно этой попытки', () => {
  render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  const session = useSession.getState()
  act(() => {
    for (const task of session.exercises) {
      session.submitCorrect([task.id])
      session.next()
    }
  })
  expect(screen.getByText('+20')).toBeTruthy()
  expect(screen.getByText('Оценка XP')).toBeTruthy()
  expect(useProgress.getState().pendingLessons).toHaveLength(1)
  act(() => useProgress.setState({ lastAward: { id: 'other', xp: 11 } }))
  expect(screen.getByText('+20')).toBeTruthy()
  act(() =>
    useProgress.setState({ lastAward: { id: session.attemptId, xp: 16 }, xp: 36, pendingLessons: [] }),
  )
  expect(screen.getByText('+16')).toBeTruthy()
  expect(screen.getByText(/Всего 36 XP/)).toBeTruthy()
  expect(screen.queryByText('Оценка XP')).toBeNull()
})

it.each(['bxr', 'ru'] as const)('ошибки в паре с первой плиткой %s затрагивают только это слово и не прерывают урок', (side) => {
  render(<LessonScreen lessonId="intro5" onExit={vi.fn()} />)
  const session = useSession.getState()
  const match = session.exercises.find((e) => e.kind === 'match')
  if (!match) throw Error('Нужны пары')
  act(() => session.start('intro5', [match]))
  const [first, second] = match.pairs
  for (let i = 0; i < 21; i++) {
    fireEvent.click(screen.getByText(first[side]))
    fireEvent.click(screen.getByText(second[side === 'ru' ? 'bxr' : 'ru']))
  }
  expect(useSession.getState().mistakes).toBe(21)
  for (const pair of match.pairs) {
    fireEvent.click(screen.getByText(pair.bxr))
    fireEvent.click(screen.getByText(pair.ru))
  }
  const stats = useProgress.getState().wordStats
  expect(Object.keys(stats).filter((id) => stats[id].errors > 0)).toEqual([first.vocabId])
  expect(useProgress.getState()).toMatchObject({ totalExercises: 1, totalMistakes: 1 })
  expect(useProgress.getState().pendingLessons).toHaveLength(1)
  fireEvent.click(screen.getByText('Завершить'))
  expect(screen.getByText('Работа над ошибками · 1 из 1')).toBeTruthy()
  const before = useProgress.getState()
  // Из пяти пар тренировка выбирает только три отвлекающих варианта.
  const wrong = match.pairs.slice(1).find((pair) => screen.queryByRole('button', { name: pair.bxr }))
  if (!wrong) throw Error('Нет неверного варианта для работы над ошибками')
  fireEvent.click(screen.getByRole('button', { name: wrong.bxr }))
  fireEvent.click(screen.getByText(first.bxr))
  fireEvent.click(screen.getByText('К результатам'))
  expect(useProgress.getState()).toBe(before)
  expect(screen.getByText('0%')).toBeTruthy()
})

it('после перезапуска сохраняет неверный вариант, попытку и уже проверенные ответы без повтора начисления', () => {
  const open = () => render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  open()
  const { attemptId, exercises } = useSession.getState()
  const first = exercises[0]
  if (first.kind !== 'select') throw Error('Ожидался выбор')
  fireEvent.click(screen.getByText('Запомнил'))
  const wrong = first.options.find((x) => x !== first.answer)!
  fireEvent.click(screen.getByText(wrong))
  const stats = useProgress.getState().wordStats
  cleanup()
  open()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(useSession.getState()).toMatchObject({ hadError: true, mistakes: 1, attemptId, exercises })
  expect(screen.getByText(wrong).closest('button')?.disabled).toBe(true)
  expect(screen.getByRole('status').textContent).toContain(first.answer)
  expect(useProgress.getState().wordStats).toEqual(stats)
  fireEvent.click(screen.getByText(first.answer))
  cleanup()
  open()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(useSession.getState().phase).toBe('checked')
  expect(useProgress.getState().totalExercises).toBe(1)
  fireEvent.click(screen.getByText('Продолжить'))
  act(() => {
    for (const task of exercises.slice(1)) {
      useSession.getState().submitCorrect([task.id])
      useSession.getState().next()
    }
  })
  expect(screen.getByText('Работа над ошибками · 1 из 1')).toBeTruthy()
  expect(useProgress.getState().pendingLessons).toEqual([expect.objectContaining({ id: attemptId })])
  cleanup()
  open()
  expect(screen.queryByText('Продолжить урок?')).toBeNull()
  expect(useProgress.getState().pendingLessons).toHaveLength(1)
})

it('восстанавливает выбранные пары и сохраняет другие незаконченные уроки', () => {
  function startAt(id: string, kind: 'match' | 'build') {
    render(<LessonScreen lessonId={id} onExit={vi.fn()} />)
    const tasks = useSession.getState().exercises
    const index = tasks.findIndex((t) => t.kind === kind)
    expect(index).toBeGreaterThanOrEqual(0)
    act(() => {
      for (const t of tasks.slice(0, index)) {
        useSession.getState().submitCorrect([t.id])
        useSession.getState().next()
      }
    })
    return tasks[index]
  }
  const match = startAt('intro5', 'match')
  if (match.kind !== 'match') throw Error('Нет пар')
  const first = match.pairs[0]
  fireEvent.click(screen.getByText(first.bxr))
  fireEvent.click(screen.getByText(first.ru))
  cleanup()
  const build = startAt('u1l2', 'build')
  if (build.kind !== 'build') throw Error('Нет сборки')
  const tile = build.tokens[0]
  fireEvent.click(screen.getAllByText(tile)[0])
  cleanup()
  render(<LessonScreen lessonId="intro5" onExit={vi.fn()} />)
  fireEvent.click(screen.getByText('Продолжить'))
  expect(screen.getByText(first.ru).closest('button')?.disabled).toBe(true)
  cleanup()
  render(<LessonScreen lessonId="u1l2" onExit={vi.fn()} />)
  fireEvent.click(screen.getByText('Продолжить'))
  expect(screen.getByText('Проверить').closest('button')?.disabled).toBe(false)
  expect(screen.queryByText('Нажимайте слова ниже…')).toBeNull()
})

it('начинает новую попытку по выбору ученика, сброс профиля удаляет сохранение', () => {
  const open = () => render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  open()
  const { attemptId } = useSession.getState()
  fireEvent.click(screen.getByText('Запомнил'))
  cleanup()
  open()
  fireEvent.click(screen.getByText('Начать заново'))
  expect(useSession.getState().attemptId).not.toBe(attemptId)
  fireEvent.click(screen.getByText('Запомнил'))
  cleanup()
  useProgress.getState().reset()
  open()
  expect(screen.queryByText('Продолжить урок?')).toBeNull()
})

it('в повторении сохраняет ввод, различает с и һ и позволяет исправить ответ', () => {
  const open = () => render(<LessonScreen lessonId="intro6" onExit={vi.fn()} />)
  open()
  const session = useSession.getState()
  const index = session.exercises.findIndex((task) => task.kind === 'build' && task.gap?.word === 'Һайн')
  expect(index).toBeGreaterThanOrEqual(0)
  act(() => {
    for (const task of session.exercises.slice(0, index)) {
      session.submitCorrect([task.id])
      session.next()
    }
  })
  const input = () => screen.getByLabelText<HTMLInputElement>('Пропущенное слово')
  fireEvent.change(input(), { target: { value: 'Сайн' } })
  fireEvent.click(screen.getByText('Проверить'))
  expect(screen.getByText(/Впишите «Һайн»/)).toBeTruthy()
  expect(useSession.getState().mistakes).toBe(1)
  cleanup()
  open()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(input().value).toBe('Сайн')
  input().setSelectionRange(0, 1)
  fireEvent.click(screen.getByText('һ'))
  expect(input().value).toBe('һайн')
  fireEvent.click(screen.getByText('Проверить'))
  expect(useSession.getState()).toMatchObject({ phase: 'checked', mistakes: 1 })
  expect(screen.getByText('Һайн даа')).toBeTruthy()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(input().value).toBe('')
  fireEvent.change(input(), { target: { value: ' ЮУН ' } })
  fireEvent.click(screen.getByText('Проверить'))
  expect(screen.getByText('Һонин юун бэ?')).toBeTruthy()
})

it.each([
  [' ҮГЛӨӨ ', 'Үглөө'],
  ['үглөөдэр', 'Үглөөдэр'],
])('засчитывает «%s» в вопросе о завтрашнем дне и сохраняет выбранную форму', (value, word) => {
  const open = () => render(<LessonScreen lessonId="u2l5" onExit={vi.fn()} />)
  open()
  const session = useSession.getState()
  const index = session.exercises.findIndex((task) => task.id === 'build:u2_tomorrow')
  expect(index).toBeGreaterThanOrEqual(0)
  act(() => {
    for (const task of session.exercises.slice(0, index)) {
      session.submitCorrect([task.id])
      session.next()
    }
  })
  const submit = (text: string) => {
    fireEvent.change(screen.getByLabelText('Пропущенное слово'), { target: { value: text } })
    fireEvent.click(screen.getByText('Проверить'))
  }
  submit('Мүнөөдэр')
  expect(screen.getByText(/Впишите «Үглөөдэр» или «Үглөө»/)).toBeTruthy()
  submit(value)
  expect(useSession.getState()).toMatchObject({ phase: 'checked', mistakes: 1 })
  expect(screen.getByText(word + ' ямар гараг бэ?')).toBeTruthy()
  cleanup()
  open()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(screen.getByText(word + ' ямар гараг бэ?')).toBeTruthy()
})

it.each(['Баярлаа', 'Һайн даа'])('засчитывает «%s» за перевод и в ситуации благодарности', (answer) => {
  render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  const session = useSession.getState()
  const tasks = session.exercises.filter((task) =>
    task.kind === 'select' && task.promptLang === 'ru' && task.vocabId === 'bayarla')
  expect(tasks).toHaveLength(2)
  for (const [index, task] of tasks.entries()) {
    act(() => {
      for (const previous of session.exercises.slice(useSession.getState().index, session.exercises.indexOf(task))) {
        session.submitCorrect([previous.id])
        session.next()
      }
    })
    if (task.kind !== 'select') throw Error('Нужен выбор ответа')
    expect(task.options).toEqual(expect.arrayContaining(['Баярлаа', 'Һайн даа']))
    expect(screen.getByText('Выберите один из двух правильных ответов.')).toBeTruthy()
    const other = answer === 'Баярлаа' ? 'Һайн даа' : 'Баярлаа'
    fireEvent.click(screen.getByRole('button', { name: answer }))
    expect(screen.getByRole('button', { name: answer }).classList.contains('border-brand')).toBe(true)
    expect(screen.getByRole('button', { name: other }).classList.contains('border-brand')).toBe(false)
    expect(screen.getByText('Также подходит «' + other + '».')).toBeTruthy()
    expect(useSession.getState()).toMatchObject({ phase: 'checked', mistakes: 0 })
    expect(screen.getByText(/может означать «Хорошо!»/)).toBeTruthy()
    if (!index) fireEvent.click(screen.getByText('Продолжить'))
  }
  expect(useProgress.getState().totalMistakes).toBe(0)
})

it('кнопка Telegram не переносит «багша» в поле для «ногоон»', () => {
  const main = vi.spyOn(tg().MainButton, 'onClick')
  render(<LessonScreen lessonId="u1l5" onExit={vi.fn()} />)
  const session = useSession.getState()
  const index = session.exercises.findIndex((e) => e.kind === 'build' && e.gap?.word === 'багша')
  expect(index).toBeGreaterThanOrEqual(0)
  act(() => {
    for (const task of session.exercises.slice(0, index)) {
      session.submitCorrect([task.id])
      session.next()
    }
  })
  const input = () => screen.getByLabelText<HTMLInputElement>('Пропущенное слово')
  fireEvent.change(input(), { target: { value: 'багша' } })
  fireEvent.click(screen.getByText('Проверить'))
  // Имитируем отложенное обновление React при синхронной смене задания в Zustand.
  act(() => startTransition(main.mock.calls.at(-1)![0]))
  expect(screen.getByText('Зелёное дерево.')).toBeTruthy()
  expect(input().value).toBe('')
  main.mockRestore()
})

it('последний ответ открывает экзамен и раздел 3 ещё до выхода с экрана проверки', () => {
  const unit = course.units[1]
  const nextLesson = course.lessons.find((lesson) => lesson.id === course.units[2].lessonIds[0])!
  for (const lesson of course.lessons) {
    if (lesson.id === 'u1l5') break
    useProgress.getState().awardLesson({ lessonId: lesson.id, score: 100, accuracy: 100, xp: 20 })
  }
  render(<LessonScreen lessonId="u1l5" onExit={vi.fn()} />)
  const session = useSession.getState()
  act(() => {
    for (const task of session.exercises.slice(0, -1)) {
      session.submitCorrect([task.id])
      session.next()
    }
  })
  expect(useProgress.getState().lessons.u1l5).toBeUndefined()
  act(() => session.submitCorrect([]))
  expect(useProgress.getState().lessons.u1l5).toBeDefined()
  expect(readCheckpoint('u1l5', useProgress.getState())).toBeUndefined()
  const xp = useProgress.getState().xp
  fireEvent.click(screen.getByText('Завершить'))
  expect(useProgress.getState().xp).toBe(xp)
  expect(useProgress.getState().lessonAttempts.u1l5).toBe(1)
  cleanup()
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<LearnPathScreen />} />
        <Route path="/exam/:unitId" element={<ExamScreen />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByLabelText<HTMLButtonElement>('Урок 1: ' + nextLesson.title).disabled).toBe(false)
  fireEvent.click(screen.getByText('Мини-экзамен · Раздел 2'))
  expect(screen.getByText('Экзамен · ' + unit.title)).toBeTruthy()
})

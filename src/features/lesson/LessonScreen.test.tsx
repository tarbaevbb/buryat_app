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

it.each(['bxr', 'ru'] as const)('ошибка в паре с первой плиткой %s затрагивает только это слово', (side) => {
  render(<LessonScreen lessonId="intro5" onExit={vi.fn()} />)
  const session = useSession.getState()
  const match = session.exercises.find((e) => e.kind === 'match')
  if (!match) throw Error('Нужны пары')
  act(() => session.start('intro5', [match]))
  const [first, second] = match.pairs
  fireEvent.click(screen.getByText(first[side]))
  fireEvent.click(screen.getByText(second[side === 'ru' ? 'bxr' : 'ru']))
  for (const pair of match.pairs) {
    fireEvent.click(screen.getByText(pair.bxr))
    fireEvent.click(screen.getByText(pair.ru))
  }
  const stats = useProgress.getState().wordStats
  expect(Object.keys(stats).filter((id) => stats[id].errors > 0)).toEqual([first.vocabId])
  fireEvent.click(screen.getByText('Завершить'))
  expect(screen.getByText('Работа над ошибками · 1 из 1')).toBeTruthy()
  const before = useProgress.getState()
  fireEvent.click(screen.getByText(second.bxr))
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
  const hearts = useProgress.getState().hearts
  cleanup()
  open()
  fireEvent.click(screen.getByText('Продолжить'))
  expect(useSession.getState()).toMatchObject({ hadError: true, mistakes: 1, attemptId, exercises })
  expect(screen.getByText(wrong).closest('button')?.disabled).toBe(true)
  expect(screen.getByRole('status').textContent).toContain(first.answer)
  expect(useProgress.getState().hearts).toBe(hearts)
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

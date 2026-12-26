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

it('карточка знакомства не расходует попытку, а повторные ошибки портят одно задание',()=>{
  render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  fireEvent.click(screen.getByText('Запомнил'))
  expect(useSession.getState()).toMatchObject({index:0,firstTry:0,results:[],mistakes:0})
  expect(useProgress.getState().totalExercises).toBe(0)
  const first=useSession.getState().exercises[0]
  if(first.kind!=='select')throw Error('Ожидался выбор перевода')
  for(const wrong of first.options.filter(item=>item!==first.answer).slice(0,2)){
    fireEvent.click(screen.getByText(wrong))
  }
  fireEvent.click(screen.getByText(first.answer))
  expect(useSession.getState()).toMatchObject({firstTry:0,mistakes:2,phase:'checked'})
  expect(useProgress.getState()).toMatchObject({totalExercises:1,totalMistakes:1})
  fireEvent.click(screen.getByText('Продолжить'))
  expect(useSession.getState()).toMatchObject({index:1,hadError:false})
})

it('итог урока заменяет оценку XP подтверждённой наградой именно этой попытки',()=>{
  render(<LessonScreen lessonId="intro1" onExit={vi.fn()} />)
  const session=useSession.getState()
  act(()=>{
    for(const task of session.exercises){
      session.submitCorrect([task.id])
      session.next()
    }
  })
  expect(screen.getByText('+20')).toBeTruthy()
  expect(screen.getByText('Оценка XP')).toBeTruthy()
  expect(useProgress.getState().pendingLessons).toHaveLength(1)
  act(()=>useProgress.setState({lastAward:{id:'other',xp:11}}))
  expect(screen.getByText('+20')).toBeTruthy()
  act(()=>useProgress.setState({lastAward:{id:session.attemptId,xp:16},xp:36,pendingLessons:[]}))
  expect(screen.getByText('+16')).toBeTruthy()
  expect(screen.getByText(/Всего 36 XP/)).toBeTruthy()
  expect(screen.queryByText('Оценка XP')).toBeNull()
})

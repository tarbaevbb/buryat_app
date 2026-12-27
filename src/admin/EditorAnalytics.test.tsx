import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { EditorAnalytics } from './EditorAnalytics'

afterEach(cleanup)
const report = {
  learners: 15,
  eligible: 4,
  returned: 3,
  accuracy: 87,
  completed: 18,
  lessons: [
    {
      lesson: 'intro1',
      attempts: 10,
      completed: 6,
      stopped: 2,
      step: 3,
      stepStops: 1,
      answered: 30,
      missed: 9,
    },
  ],
  tasks: [{ lesson: 'intro1', task: 'select:ger', answered: 10, missed: 4 }],
}
function open(rpc: ReturnType<typeof vi.fn>) {
  render(<EditorAnalytics client={{ rpc } as unknown as SupabaseClient} />)
}

it('показывает сводку, места остановок и ошибки, обновляет период и скрывает отчёт при отзыве прав', async () => {
  const rpc = vi
    .fn()
    .mockResolvedValueOnce({ data: report })
    .mockResolvedValueOnce({ error: { code: '42501' } })
  open(rpc)
  expect(await screen.findByText('75%')).toBeTruthy()
  expect(screen.getByText('87%')).toBeTruthy()
  expect(screen.getByText('С ошибкой · 9 из 30 заданий (30%)')).toBeTruthy()
  expect(screen.getByText(/№3 · 1 из 2/)).toBeTruthy()
  expect(screen.getByText('На русский · Гэр')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '30 дней' }))
  expect((await screen.findByRole('alert')).textContent).toContain('Нет доступа')
  expect(screen.queryByText('87%')).toBeNull()
  expect(rpc.mock.calls).toEqual([
    ['editor_analytics', { p_days: 7 }],
    ['editor_analytics', { p_days: 30 }],
  ])
})

it('позволяет повторить запрос и отличает отсутствие наблюдений от 0%', async () => {
  const rpc = vi
    .fn()
    .mockRejectedValueOnce(Error('offline'))
    .mockResolvedValueOnce({
      data: {
        ...report,
        learners: 0,
        completed: 0,
        returned: 0,
        eligible: 0,
        accuracy: null,
        lessons: [],
        tasks: [],
      },
    })
  open(rpc)
  expect((await screen.findByRole('alert')).textContent).toContain('Не удалось загрузить')
  fireEvent.click(screen.getByRole('button', { name: 'Обновить' }))
  expect(await screen.findAllByText('—')).toHaveLength(2)
  expect(screen.getByText(/Ошибки за этот период пока/)).toBeTruthy()
})

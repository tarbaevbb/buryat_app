import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, it, expect, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CourseReport } from './CourseReport'
import { Friends } from './Friends'
import { EditorReports } from '../admin/EditorReports'

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../lib/supabase', () => ({ supabase: { rpc }, isCloudEnabled: true }))
vi.mock('../lib/accountStorage', () => ({ account: { owner: 1 } }))
afterEach(() => {
  cleanup()
  rpc.mockReset()
})

it('повторяет отправку комментария с тем же ID и версией после ошибки', async () => {
  rpc.mockResolvedValueOnce({ error: { message: 'offline' } }).mockResolvedValueOnce({ error: null })
  render(<CourseReport lesson="intro1" task="select:test" />)
  fireEvent.click(screen.getByText('Сообщить об ошибке'))
  fireEvent.change(screen.getByRole('textbox'), { target: { value: ' Пример ' } })
  fireEvent.click(screen.getByText('Отправить'))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByText('Отправить'))
  await screen.findByText(/отправлено редактору/)
  expect(rpc.mock.calls[0]).toEqual(rpc.mock.calls[1])
  expect(rpc.mock.calls[0]).toEqual([
    'report_course_error',
    {
      p_id: expect.any(String),
      p_version: expect.stringMatching(/^[0-9a-f]+$/),
      p_lesson: 'intro1',
      p_task: 'select:test',
      p_comment: 'Пример',
    },
  ])
})
it('редактор видит контекст и может закрыть сообщение', async () => {
  rpc
    .mockResolvedValueOnce({
      data: [
        {
          id: 'ticket',
          lesson: 'intro1',
          task: 'test',
          comment: 'Опечатка',
          version: 'a1',
          sent: '2026-12-26',
        },
      ],
    })
    .mockResolvedValueOnce({ data: [] })
  render(<EditorReports client={{ rpc } as unknown as SupabaseClient} />)
  await screen.findByText('Опечатка')
  expect(screen.getByText(/intro1 · курс a1/)).toBeTruthy()
  fireEvent.click(screen.getByText('Проверено'))
  await screen.findByText('Нет сообщений')
  expect(rpc).toHaveBeenLastCalledWith('editor_reports', { p_resolved: false, p_toggle: 'ticket' })
})
it('присоединяется только по явному действию, позволяет отключить сравнение', async () => {
  rpc
    .mockResolvedValueOnce({ data: { rows: [] } })
    .mockResolvedValueOnce({ data: { rows: [{ name: 'Бадма', xp: 17, id: 'peer', me: false }] } })
    .mockResolvedValueOnce({ data: { rows: [] } })
  render(<Friends online />)
  expect(rpc).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Соревнование с друзьями'))
  await waitFor(() => expect(screen.getByText('Пригласить друга').hasAttribute('disabled')).toBe(false))
  fireEvent.change(screen.getByLabelText('Код друга'), { target: { value: 'invite' } })
  expect(rpc).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('Принять'))
  await screen.findByText('Бадма')
  expect(rpc).toHaveBeenLastCalledWith('friend_scores', { p_action: 'accept', p_value: 'invite' })
  fireEvent.click(screen.getByText('Отключить'))
  await waitFor(() => expect(screen.queryByText('Бадма')).toBeNull())
  expect(rpc).toHaveBeenLastCalledWith('friend_scores', { p_action: 'remove', p_value: 'peer' })
})

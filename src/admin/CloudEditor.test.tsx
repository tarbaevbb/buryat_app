import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CloudEditor } from './CloudEditor'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

async function request() {
  const auth = {
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
    verifyOtp: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }),
    signOut: vi.fn(),
  }
  const rpc = vi.fn()
  render(<CloudEditor client={{ auth, rpc } as unknown as SupabaseClient} />)
  fireEvent.change(screen.getByLabelText('Электронная почта'), { target: { value: 'Teacher@example.test' } })
  fireEvent.click(screen.getByText('Получить код'))
  fireEvent.change(await screen.findByLabelText('Код из письма'), { target: { value: '01234567' } })
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'teacher@example.test',
    options: { shouldCreateUser: false },
  })
  return { auth, rpc }
}

it('не открывает курс с неверным кодом', async () => {
  const { auth, rpc } = await request()
  auth.verifyOtp.mockResolvedValue({ error: {}, data: { session: null } })
  fireEvent.click(screen.getByText('Войти'))
  await screen.findByRole('alert')
  expect(auth.verifyOtp).toHaveBeenCalledWith({
    email: 'teacher@example.test',
    type: 'email',
    token: '01234567',
  })
  expect(rpc).not.toHaveBeenCalled()
})

it('закрывает сессию без доступа к редактору', async () => {
  const { auth, rpc } = await request()
  rpc.mockResolvedValue({ error: { code: '42501' } })
  fireEvent.click(screen.getByText('Войти'))
  await screen.findByText(/Нет доступа/)
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(screen.queryByText('Словарь')).toBeNull()
})

it('сохраняет личный черновик и предупреждает о конфликте версий', async () => {
  const { rpc } = await request()
  rpc.mockResolvedValueOnce({ data: { role: 'teacher', revision: null, data: null } })
  fireEvent.click(screen.getByText('Войти'))
  const title = await screen.findByLabelText('Название урока')
  fireEvent.change(title, { target: { value: 'Мой урок' } })
  fireEvent.click(screen.getByText(/Изменения ·/))
  rpc.mockResolvedValueOnce({ data: { revision: 'rev1' } })
  fireEvent.click(screen.getByText('Сохранить черновик'))
  await screen.findByText(/Личный черновик сохранён/)
  expect(rpc).toHaveBeenCalledWith('editor_workspace', { p_content: expect.any(Object), p_revision: null })
  fireEvent.change(screen.getByLabelText('Название урока'), { target: { value: 'Ещё одна правка' } })
  fireEvent.click(screen.getByText(/Изменения ·/))
  rpc.mockResolvedValueOnce({ error: { message: 'draft_conflict' } })
  fireEvent.click(screen.getByText('Сохранить черновик'))
  await screen.findByText(/Черновик уже изменён/)
  expect(rpc).toHaveBeenLastCalledWith('editor_workspace', {
    p_content: expect.any(Object),
    p_revision: 'rev1',
  })
})

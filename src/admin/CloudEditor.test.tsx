import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CloudEditor } from './CloudEditor'

afterEach(() => {
  vi.restoreAllMocks()
  cleanup()
  sessionStorage.clear()
})

async function request() {
  const auth = {
    getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    signInWithOtp: vi.fn().mockResolvedValue({ error: null }),
    verifyOtp: vi.fn().mockResolvedValue({ data: { session: {} }, error: null }),
    signOut: vi.fn(),
  }
  const rpc = vi.fn()
  const invoke = vi.fn()
  render(<CloudEditor client={{ auth, rpc, functions: { invoke } } as unknown as SupabaseClient} />)
  fireEvent.change(await screen.findByLabelText('Электронная почта'), {
    target: { value: 'Teacher@example.test' },
  })
  fireEvent.click(screen.getByText('Получить код'))
  fireEvent.change(await screen.findByLabelText('Код из письма'), { target: { value: '01234567' } })
  expect(auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'teacher@example.test',
    options: { shouldCreateUser: false },
  })
  return { auth, rpc, invoke }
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
  expect(screen.queryByText('Пользователи')).toBeNull()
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

it('администратор управляет доступом других пользователей без потери черновика', async () => {
  const { rpc, invoke } = await request()
  const self = { email: 'owner@example.test', role: 'admin', self: true }
  const teacher = { email: 'new@example.test', role: 'teacher', self: false }
  const members = (...others: (typeof self)[]) => ({ data: [self, ...others] })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
  rpc.mockResolvedValueOnce({ data: { role: 'admin' } }).mockResolvedValueOnce(members())
  fireEvent.click(screen.getByText('Войти'))
  fireEvent.change(await screen.findByLabelText('Название урока'), { target: { value: 'Правка' } })
  fireEvent.click(screen.getByText('Пользователи'))
  await screen.findByText(self.email)
  expect(screen.queryByText('Отозвать доступ')).toBeNull()
  fireEvent.change(await screen.findByLabelText('Электронная почта'), { target: { value: teacher.email } })
  invoke.mockResolvedValueOnce({ data: { status: 'invited' } })
  rpc.mockResolvedValueOnce(members(teacher))
  fireEvent.click(screen.getByText('Пригласить'))
  await screen.findByText(teacher.email)
  expect(invoke).toHaveBeenCalledWith('editor-invite', { body: { email: teacher.email, role: 'teacher' } })
  rpc.mockResolvedValueOnce({ data: 'ok' }).mockResolvedValueOnce(members({ ...teacher, role: 'admin' }))
  fireEvent.click(screen.getByText('Назначить администратором'))
  await screen.findByText('Назначить преподавателем')
  expect(rpc).toHaveBeenCalledWith('editor_users', {
    p_action: 'role',
    p_email: teacher.email,
    p_role: 'admin',
    p_expected: 'teacher',
  })
  confirm.mockReturnValueOnce(false)
  fireEvent.click(screen.getByText('Отозвать доступ'))
  expect(screen.queryByText(teacher.email)).not.toBeNull()
  rpc.mockResolvedValueOnce({ data: 'ok' }).mockResolvedValueOnce(members())
  fireEvent.click(screen.getByText('Отозвать доступ'))
  await screen.findByText('Доступ отозван.')
  expect(screen.queryByText(teacher.email)).toBeNull()
  fireEvent.click(screen.getByText('Урок'))
  expect((screen.getByLabelText('Название урока') as HTMLInputElement).value).toBe('Правка')
})

it('повторно проверяет права после перезагрузки и не показывает редактор при отзыве доступа', async () => {
  const auth = {
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }),
    getSession: vi.fn().mockResolvedValue({ data: { session: { user: { email: 'owner@example.test' } } } }),
    signOut: vi.fn(),
  }
  const rpc = vi.fn().mockResolvedValue({ error: { code: '42501' } })
  render(<CloudEditor client={{ auth, rpc } as unknown as SupabaseClient} />)
  await screen.findByText(/Нет доступа/)
  expect(rpc).toHaveBeenCalledWith('editor_workspace')
  expect(auth.signOut).toHaveBeenCalledWith({ scope: 'local' })
  expect(screen.queryByText('Пользователи')).toBeNull()
})

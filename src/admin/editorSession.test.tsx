import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createEditorClient, editorSessionKey } from './editorClient'
import { CloudEditor } from './CloudEditor'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

it('восстанавливает вкладку и правки без второго кода, выводит адрес и роль отдельно', async () => {
  const email = 'owner@example.test'
  const url = 'https://editor.example.test'
  const calls: string[] = []
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = new URL(input instanceof Request ? input.url : String(input)).pathname
    calls.push(path)
    switch (path) {
      case '/auth/v1/verify':
        return Response.json({
          access_token: 'test.session.token',
          token_type: 'bearer',
          expires_in: 3600,
          refresh_token: 'fake',
          user: { id: 'editor', email },
        })
      case '/rest/v1/rpc/editor_workspace':
        return Response.json({ role: 'admin', data: null, revision: null })
      case '/auth/v1/logout':
        return new Response(null, { status: 204 })
      default:
        throw Error('Unexpected request ' + path)
    }
  })
  const first = createEditorClient(url, 'public-test-key')
  const result = await first.auth.verifyOtp({ email, token: '123456', type: 'email' })
  expect(result.error).toBeNull()
  expect(sessionStorage.getItem(editorSessionKey)).toBeTruthy()
  expect(localStorage.getItem(editorSessionKey)).toBeNull()
  const view = render(<CloudEditor client={first} />)
  const title = await screen.findByLabelText('Название урока')
  fireEvent.change(title, { target: { value: 'Правка до перезагрузки' } })
  view.unmount()
  first.auth.stopAutoRefresh()
  const second = createEditorClient(url, 'public-test-key')
  render(<CloudEditor client={second} />)
  await screen.findByText('Пользователи')
  expect((screen.getByLabelText('Название урока') as HTMLInputElement).value).toBe('Правка до перезагрузки')
  expect(screen.getByText(email).classList.contains('block')).toBe(true)
  expect(screen.getByText('Администратор').classList.contains('block')).toBe(true)
  expect(calls).toEqual(['/auth/v1/verify', '/rest/v1/rpc/editor_workspace', '/rest/v1/rpc/editor_workspace'])
  cleanup()
  await second.auth.signOut({ scope: 'local' })
  second.auth.stopAutoRefresh()
  expect(sessionStorage.getItem(editorSessionKey)).toBeNull()
})

import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { original, type Content } from '../data/course'
import type { Workshop } from '../data/types'
import { Editor } from './Editor'
import { changes } from './model'
import { validate } from './validate'

const sample: Workshop = {
  unitId: 'intro',
  title: 'Знакомство',
  goal: 'Поблагодарите собеседника.',
  theory: 'Для благодарности можно использовать «Баярлаа» и «Һайн даа».',
  source: 'Разговорник, с. 10',
  examples: [{ bxr: 'Ехэ һайн даа!', ru: 'Большое спасибо!' }],
  dialogue: [
    { bxr: 'Сайн байна!', ru: 'Здравствуйте!' },
    { bxr: 'Сайн.', ru: 'Здравствуйте.' },
  ],
  tasks: [
    {
      kind: 'choice',
      prompt: 'Как сказать спасибо?',
      options: ['Баярлаа', 'Һайн даа', 'Баяртай'],
      answers: ['Баярлаа', 'Һайн даа'],
      explanation: '«Баяртай» говорят при прощании.',
    },
    {
      kind: 'input',
      prompt: 'Поблагодарите собеседника.',
      answers: ['Баярлаа', 'Һайн даа'],
      explanation: '«Һайн даа» также может означать «Хорошо».',
    },
    {
      kind: 'self',
      prompt: 'Приветствуйте собеседника.',
      answers: ['Сайн байна!'],
      explanation: 'Так можно поздороваться со взрослым.',
    },
  ],
}
const data: Content = { ...original, workshops: [sample] }
const revision = 'workshop-test'
const key = 'draft:' + revision

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.removeItem(key)
})

it('редактирует ключи вместе с вариантами и сохраняет их при повторном открытии', async () => {
  const open = () => {
    render(<Editor initial={{ data, revision }} />)
    fireEvent.click(screen.getByText('Практикум'))
  }
  open()
  fireEvent.change(screen.getByLabelText('Вариант 2'), { target: { value: 'Һайн даа!' } })
  fireEvent.change(screen.getByLabelText('Образец ответа'), { target: { value: 'Сайн байна!\nСайн.' } })
  cleanup()
  open()
  expect(screen.getByLabelText<HTMLInputElement>('Вариант 2').value).toBe('Һайн даа!')
  expect(screen.getAllByLabelText<HTMLInputElement>('Верный ответ').map((el) => el.checked)).toEqual([
    true,
    true,
    false,
  ])
  const saved: Content = JSON.parse(localStorage.getItem(key)!)
  const tasks = saved.workshops![0].tasks
  expect(tasks[0].answers).toEqual(['Баярлаа', 'Һайн даа!'])
  expect(tasks[2].answers).toEqual(['Сайн байна!\nСайн.'])
  expect(changes(data, saved)).toEqual(['Практикум · Знакомство'])
  const request = vi.fn().mockResolvedValue({ ok: true, json: () => ({ revision: 'next' }) })
  vi.stubGlobal('fetch', request)
  fireEvent.click(screen.getByText('Изменения · 1'))
  fireEvent.click(screen.getByText('Сохранить курс'))
  await waitFor(() => expect(localStorage.getItem(key)).toBeNull())
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ data: saved, revision })
})

it('принимает старый курс и создаёт практикум для выбранного раздела', () => {
  const legacy = { ...data }
  delete legacy.workshops
  expect(validate(legacy)).toEqual([])
  render(<Editor initial={{ data: legacy, revision }} />)
  fireEvent.click(screen.getByText('Практикум'))
  const unit = legacy.units[1]
  fireEvent.change(screen.getByLabelText('Раздел практикума'), { target: { value: unit.lessons[0].id } })
  fireEvent.click(screen.getByText('Создать практикум'))
  const draft = JSON.parse(localStorage.getItem(key)!)
  expect(draft.workshops).toMatchObject([{ unitId: unit.id, title: unit.title }])
  fireEvent.click(screen.getByText('Изменения · 1'))
  expect(screen.getByText<HTMLButtonElement>('Сохранить курс').disabled).toBe(true)
})

it('не допускает удаления опубликованного практикума, неизвестных разделов и неоднозначных ключей', () => {
  expect(validate(data)).toEqual([])
  expect(validate({ ...data, workshops: [] }, data).join()).toContain('нельзя удалить')
  expect(validate({ ...data, workshops: [sample, sample] }).join()).toContain('повторяется intro')
  const invalid = structuredClone(data)
  const workshop = invalid.workshops![0]
  workshop.unitId = 'missing'
  workshop.tasks[0].answers = ['Нет в вариантах']
  workshop.tasks[1].answers = ['Һайн даа!', 'һайн даа']
  workshop.tasks[2].answers = []
  const errors = validate(invalid).join()
  expect(errors).toContain('нет раздела')
  expect(errors).toContain('проверьте варианты')
  expect(errors).toContain('повторяется')
  expect(errors).toContain('укажите правильный ответ')
})

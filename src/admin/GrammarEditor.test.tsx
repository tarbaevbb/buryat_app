import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { original, type Content } from '../data/course'
import type { GrammarLesson } from '../data/types'
import { Editor } from './Editor'
import { courseImpact } from './courseImpact'
import { changes } from './model'
import { validate } from './validate'

const rule: GrammarLesson = {
  id: 'vowels_long',
  title: 'Долгие гласные',
  goal: 'Узнать долгую гласную.',
  source: 'Материалы курса',
  sections: [
    {
      title: 'Долгое «ээ»',
      text: 'Две буквы обозначают один долгий звук.',
      examples: [{ bxr: 'Мэндээ', ru: 'Привет' }],
    },
  ],
  tasks: [
    {
      kind: 'choice',
      prompt: 'Какой звук долгий в слове «Мэндээ»?',
      options: ['Ээ', 'Аа'],
      answers: ['Ээ'],
      explanation: 'В конце слова две буквы «э».',
    },
    {
      kind: 'input',
      prompt: 'Мэнд___',
      answers: ['ээ'],
      explanation: 'Напишите две буквы «э».',
    },
  ],
  vocabIds: [],
  sentenceIds: [],
}
const data: Content = {
  ...original,
  grammar: [rule, { ...structuredClone(rule), id: 'vowels', title: 'Гласные' }],
}
const revision = 'grammar-test'
const key = 'draft:' + revision
const saved = (): Content => JSON.parse(localStorage.getItem(key)!)
function open(initial = data) {
  render(<Editor initial={{ data: initial, revision }} />)
  fireEvent.click(screen.getByText('Грамматика'))
}
const edit = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  localStorage.removeItem(key)
  sessionStorage.removeItem('cloud:editor@example.test · Преподаватель:' + key)
})

it('сохраняет правила, таблицы и ключи без изменения основных уроков', async () => {
  open()
  edit('Общая тема · необязательно', 'Гласные звуки')
  edit('Объяснение правила 1', 'Пишем две одинаковые гласные.')
  edit('Пример 1', 'Мэндээ!')
  edit('Вариант 1', 'ЭЭ')
  edit('Источник и страницы', 'С. 10')
  cleanup()
  open()
  const draft = saved()
  expect(draft.grammar![0]).toMatchObject({
    topic: 'Гласные звуки',
    sections: [{ text: 'Пишем две одинаковые гласные.', examples: [{ bxr: 'Мэндээ!', ru: 'Привет' }] }],
    source: 'С. 10',
  })
  expect(draft.grammar![0].tasks[0].answers).toEqual(['ЭЭ'])
  expect(changes(data, draft)).toEqual(['Грамматика · Долгие гласные'])
  expect(courseImpact(data, draft)).toEqual([expect.stringContaining('«Долгие гласные»')])
  expect(validate(draft, data)).toEqual([])
  const request = vi.fn().mockResolvedValue({ ok: true, json: () => ({ revision: 'next' }) })
  vi.stubGlobal('fetch', request)
  fireEvent.click(screen.getByText('Изменения · 1'))
  fireEvent.click(screen.getByText('Сохранить курс'))
  await waitFor(() => expect(localStorage.getItem(key)).toBeNull())
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ revision, data: draft })
})

it('связывает слова и предложения в обе стороны и допускает несколько правил у карточки', async () => {
  open()
  edit('Найти слово или выражение', 'МЭНДЭЭ')
  fireEvent.click(screen.getByLabelText(/Мэндээ — Привет/))
  edit('Найти предложение', 'u3s1')
  fireEvent.click(screen.getByLabelText(/Сайн байна! — Здравствуйте!/))
  expect(saved().grammar![0]).toMatchObject({ vocabIds: ['mendee_greet'], sentenceIds: ['u3s1'] })
  fireEvent.click(screen.getByText('Урок'))
  const entry = screen
    .getAllByDisplayValue('Мэндээ')
    .map((el) => el.closest<HTMLElement>('.entry')!)
    .find((entry) => entry && within(entry).queryByDisplayValue('Привет'))!
  fireEvent.click(within(entry).getByText(/Ссылки на правила/))
  const box = await within(entry).findByLabelText<HTMLInputElement>('Долгие гласные')
  expect(box.checked).toBe(true)
  fireEvent.click(within(entry).getByLabelText('Гласные'))
  expect(saved().grammar!.map((item) => item.vocabIds)).toEqual([['mendee_greet'], ['mendee_greet']])
  fireEvent.click(box)
  expect(saved().grammar!.map((item) => item.vocabIds)).toEqual([[], ['mendee_greet']])
  expect(courseImpact(data, saved())).toEqual([])
  expect(validate(saved(), data)).toEqual([])
})

it('восстанавливает грамматику той же ревизии и не теряет другие изменения старого черновика', () => {
  const old = structuredClone(data)
  delete old.grammar
  old.units[0].title = 'Новый заголовок'
  localStorage.setItem(key, JSON.stringify(old))
  open()
  edit('Урок грамматики', 'vowels')
  edit('Название правила', 'Изучаем гласные')
  expect(saved().units[0].title).toBe(old.units[0].title)
  expect(saved().grammar!.map((item) => item.title)).toEqual([rule.title, 'Изучаем гласные'])
  expect(data.grammar![1].title).toBe('Гласные')
})

it('по запросу добавляет опубликованные правила в старый облачный черновик с доступными ссылками', async () => {
  const old = structuredClone(original)
  delete old.grammar
  old.units = old.units.slice(0, 1)
  old.units[0].title = 'Моя версия курса'
  old.workshops = old.workshops?.filter((item) => item.unitId === old.units[0].id)
  const vocab = new Set(old.units[0].lessons.flatMap((item) => item.vocabIds))
  const sentences = new Set(old.units[0].lessons.flatMap((item) => item.sentenceIds))
  old.vocab = old.vocab.filter((item) => vocab.has(item.id))
  old.sentences = old.sentences.filter((item) => sentences.has(item.id))
  const workspace = {
    email: 'editor@example.test',
    roleLabel: 'Преподаватель',
    logout: vi.fn(),
    uploadVoice: vi.fn(),
    saveDraft: vi.fn().mockResolvedValue('next'),
  }
  render(<Editor initial={{ data: old, revision }} workspace={workspace} />)
  fireEvent.click(screen.getByText('Грамматика'))
  expect(screen.getByText('Изменения · 0')).toBeTruthy()
  fireEvent.click(screen.getByText(/Загрузить правила в черновик/))
  expect(screen.queryByText(/Загрузить правила в черновик/)).toBeNull()
  expect(workspace.saveDraft).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Изменения · ' + original.grammar!.length))
  fireEvent.click(screen.getByText('Сохранить черновик'))
  await screen.findByText(/Личный черновик сохранён/)
  const expected = original.grammar!.map((lesson) => ({
    ...lesson,
    vocabIds: lesson.vocabIds.filter((id) => vocab.has(id)),
    sentenceIds: lesson.sentenceIds.filter((id) => sentences.has(id)),
  }))
  expect(workspace.saveDraft).toHaveBeenCalledWith({ ...old, grammar: expected }, revision)
  expect(old.grammar).toBeUndefined()
})

it('создаёт урок в старом курсе и запрещает сохранение пустых полей', () => {
  const old = { ...data }
  delete old.grammar
  expect(validate(old)).toEqual([])
  open(old)
  fireEvent.click(screen.getByText('+ Урок грамматики'))
  fireEvent.click(screen.getByText('+ Объяснение с примерами'))
  fireEvent.click(screen.getByText('+ Ввод текста'))
  fireEvent.click(screen.getByText('+ Самопроверка'))
  const [lesson] = saved().grammar!
  expect(lesson.sections).toHaveLength(2)
  expect(lesson.tasks.map((t) => t.kind)).toEqual(['choice', 'input', 'self'])
  fireEvent.click(screen.getByText('Изменения · 1'))
  expect(screen.getByText<HTMLButtonElement>('Сохранить курс').disabled).toBe(true)
})

it('проверяет ID, привязки, образцы ответов и ключи грамматики', () => {
  expect(validate(data)).toEqual([])
  expect(validate({ ...data, grammar: [] }, data).join()).toContain('нельзя удалить')
  expect(validate({ ...data, grammar: [rule, rule] }).join()).toContain('повторяется vowels_long')
  const invalid = structuredClone(data)
  const lesson = invalid.grammar![0]
  lesson.vocabIds = ['missing_word', 'missing_word']
  lesson.sentenceIds = ['missing_sentence']
  lesson.tasks[0].answers = ['Нет варианта']
  lesson.tasks[0].options = ['?', 'Ээ']
  lesson.tasks[1].answers = ['Ээ!', 'ээ']
  const errors = validate(invalid).join()
  expect(errors).toContain('нет слова missing_word')
  expect(errors).toContain('нет предложения missing_sentence')
  expect(errors).toContain('повторяется missing_word')
  expect(errors).toContain('проверьте варианты')
  expect(errors).toContain('знаков препинания')
  expect(errors).toContain('повторяется ээ')
  const free = structuredClone(data)
  const task = free.grammar![0].tasks[1]
  task.kind = 'self'
  task.answers = ['Жаргал']
  expect(validate(free)).toEqual([])
  task.answers.push('Баир')
  expect(validate(free).join()).toContain('нужен один образец ответа')
})

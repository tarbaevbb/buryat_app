import Papa from 'papaparse'
import type { Content, LessonSpec } from '../data/course'
import { normalize } from '../lib/normalize'

export const makeId = () => 'c_' + crypto.randomUUID().replaceAll('-', '')
export function newLesson(review = false): LessonSpec {
  return {
    id: makeId(),
    title: review ? 'Повторение раздела' : 'Новый урок',
    titleBxr: review ? 'Дахин һанаха' : '',
    kind: review ? 'review' : 'lesson',
    vocabIds: [],
    sentenceIds: [],
  }
}
export function addUnit(data: Content) {
  const unit = {
    id: makeId(),
    title: 'Новый раздел',
    titleBxr: '',
    emoji: '📚',
    description: '',
    color: '#1cb0f6',
    colorShadow: '#1899d6',
    lessons: [newLesson(), newLesson(true)],
  }
  data.units.push(unit)
  return unit
}
export type Bank = 'vocab' | 'sentences'
export const ids = (l: Pick<LessonSpec, 'vocabIds' | 'sentenceIds'>, bank: Bank) =>
  bank === 'vocab' ? l.vocabIds : l.sentenceIds
export function parseTable(source: string) {
  const result = Papa.parse<string[]>(source.trim().replace(/^\uFEFF/, ''), {
    skipEmptyLines: 'greedy',
    delimitersToGuess: ['\t', ';', ','],
  })
  if (result.errors.length || result.data.some((r) => r.length !== 2 || r.some((cell) => !cell.trim())))
    throw Error('Ожидаются две заполненные колонки. Разделитель — табуляция, точка с запятой или запятая.')
  return result.data.map(([bxr, ru]) => ({ bxr: bxr.trim(), ru: ru.trim() }))
}
export type Pair = { bxr: string; ru: string }
export function findEntry(data: Content, bank: Bank, row: Pair) {
  const matches = data[bank].filter((v) => normalize(v.bxr) === normalize(row.bxr))
  return matches.find((v) => normalize(v.ru) === normalize(row.ru)) ?? matches[0]
}
export function attach(data: Content, l: LessonSpec, bank: Bank, rows: Pair[]) {
  for (const row of rows) {
    let item = findEntry(data, bank, row)
    if (!item) {
      item = { ...row, id: makeId(), tags: [] }
      if (bank === 'vocab') data.vocab.push({ ...item, pos: 'phrase' })
      else data.sentences.push(item)
    }
    if (!ids(l, bank).includes(item.id)) ids(l, bank).push(item.id)
  }
}
export function changes(base: Content, data: Content) {
  const lines: string[] = []
  function compare(old: { id: string }[], items: { id: string }[], label: string) {
    items.forEach((item, index) => {
      const i = old.findIndex((x) => x.id === item.id)
      const name = 'title' in item ? item.title : 'bxr' in item ? item.bxr : item.id
      if (i < 0) lines.push('+ ' + label + ' · ' + name)
      else if (
        (i !== index && (label === 'Раздел' || label === 'Урок')) ||
        JSON.stringify(old[i]) !== JSON.stringify(item)
      )
        lines.push(label + ' · ' + name)
    })
  }
  const info = (d: Content) => d.units.map((u) => ({ ...u, lessons: u.lessons.map((l) => l.id) }))
  compare(info(base), info(data), 'Раздел')
  compare(
    base.units.flatMap((u) => u.lessons),
    data.units.flatMap((u) => u.lessons),
    'Урок',
  )
  compare(base.vocab, data.vocab, 'Слово')
  compare(base.sentences, data.sentences, 'Предложение')
  const workshops = (d: Content) => (d.workshops ?? []).map((w) => ({ ...w, id: w.unitId }))
  compare(workshops(base), workshops(data), 'Практикум')
  compare(base.grammar ?? [], data.grammar ?? [], 'Грамматика')
  return lines
}

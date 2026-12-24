import { useState } from 'react'
import type { Content, LessonSpec } from '../data/course'
import { parseTable, findEntry, attach, type Pair, type Bank } from './model'
import { normalize } from '../lib/normalize'
import sample from '../../Уроки/Знакомство.csv?raw'

export function Import({ data, lesson, done }: { data: Content; lesson: LessonSpec; done: () => void }) {
  const [bank, setBank] = useState<Bank>('vocab')
  const [rows, setRows] = useState<Pair[]>([])
  const [error, setError] = useState('')
  const [target, setTarget] = useState(lesson.id)
  const [selected, choose] = useState<number[]>([])
  const lessons = data.units.flatMap((u) => u.lessons)
  function load(source: string) {
    try {
      const list = parseTable(source)
      setRows(list)
      setError('')
      choose([])
    } catch (e) {
      setRows([])
      choose([])
      setError(String(e))
    }
  }
  const repeated = (r: Pair, i: number) => rows.findIndex((x) => normalize(x.bxr) === normalize(r.bxr)) !== i
  return (
    <>
      <h2>Импорт таблицы</h2>
      <p>
        Сначала бурятский, затем русский. Отметьте строки для одного урока. Строку заголовков не отмечайте.
        Совпадения используют перевод из словаря.
      </p>
      <div className="line">
        <input
          aria-label="Файл таблицы"
          type="file"
          accept=".csv,.tsv,.txt"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) load(await f.text())
          }}
        />
        <button onClick={() => load(sample.slice(sample.indexOf('\n') + 1))}>Открыть «Знакомство»</button>
      </div>
      <div className="line">
        <select
          aria-label="Куда импортировать"
          value={bank}
          onChange={(e) => setBank(e.target.value as Bank)}
        >
          <option value="vocab">Выражения</option>
          <option value="sentences">Предложения</option>
        </select>
        <select aria-label="Урок для импорта" value={target} onChange={(e) => setTarget(e.target.value)}>
          {data.units.map((u) => (
            <optgroup key={u.id} label={u.title}>
              {u.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button onClick={() => choose(rows.flatMap((r, i) => (repeated(r, i) ? [] : [i])))}>
          Выбрать все
        </button>
        <button
          className="primary"
          disabled={!selected.length}
          onClick={() => {
            attach(
              data,
              lessons.find((l) => l.id === target)!,
              bank,
              rows.filter((_, i) => selected.includes(i)),
            )
            setRows(rows.filter((_, i) => !selected.includes(i)))
            choose([])
            done()
          }}
        >
          Добавить ({selected.length})
        </button>
      </div>
      <p role="alert">{error}</p>
      {rows.map((r, i) => {
        const item = findEntry(data, bank, r)
        return (
          <label className="row" key={i}>
            <input
              type="checkbox"
              disabled={repeated(r, i)}
              checked={selected.includes(i)}
              onChange={(e) => choose(e.target.checked ? [...selected, i] : selected.filter((n) => n !== i))}
            />
            <b>{r.bxr}</b>
            <span>{r.ru}</span>
            <small>{repeated(r, i) ? 'Повтор в файле' : item ? 'Есть · ' + item.ru : 'Новая запись'}</small>
          </label>
        )
      })}
    </>
  )
}

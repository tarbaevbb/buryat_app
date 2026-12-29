import { ChevronDown, Trash2 } from 'lucide-react'
import type { Content, UnitSpec } from '../data/course'
import type { WorkshopLine, WorkshopTask } from '../data/types'

const kinds = { choice: 'Выбор ответа', input: 'Ввод текста', self: 'Самопроверка' }
const blankLine = (): WorkshopLine => ({ bxr: '', ru: '' })
const blankTask = (kind: WorkshopTask['kind']): WorkshopTask => ({
  kind,
  prompt: '',
  explanation: '',
  ...(kind === 'choice' ? { options: ['', '', ''], answers: [] } : { answers: [''] }),
})

interface Props {
  data: Content
  unit: UnitSpec
  setActive: (id: string) => void
  commit: () => void
  published: boolean
}

export function WorkshopEditor({ data, unit, setActive, commit, published }: Props) {
  const workshop = data.workshops?.find((w) => w.unitId === unit.id)
  function field(label: string, value: string, change: (value: string) => void, rows = 0) {
    const props = {
      value,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        change(e.target.value)
        commit()
      },
    }
    return (
      <label className="field">
        {label}
        {rows ? <textarea rows={rows} {...props} /> : <input {...props} />}
      </label>
    )
  }
  function remove(label: string, disabled: boolean, action: () => void) {
    return (
      <button
        aria-label={'Удалить ' + label}
        disabled={disabled}
        onClick={() => {
          action()
          commit()
        }}
      >
        <Trash2 size={16} aria-hidden />
      </button>
    )
  }
  function lines(rows: WorkshopLine[], dialogue = false) {
    const name = dialogue ? 'Реплика' : 'Пример'
    return (
      <details>
        <summary>
          {dialogue ? 'Диалог' : 'Примеры'} · {rows.length}
          <small>{rows[0]?.bxr}</small>
          <ChevronDown className="chevron" size={20} aria-hidden />
        </summary>
        <div className="settings">
          {rows.map((row, i) => (
            <div key={i} className="line">
              {field(name + ' ' + (i + 1), row.bxr, (value) => (row.bxr = value))}
              {field('Перевод', row.ru, (value) => (row.ru = value))}
              {remove((dialogue ? 'реплику ' : 'пример ') + (i + 1), rows.length <= (dialogue ? 2 : 1), () =>
                rows.splice(i, 1),
              )}
            </div>
          ))}
          <button
            onClick={() => {
              rows.push(blankLine())
              commit()
            }}
          >
            {dialogue ? 'Добавить реплику' : 'Добавить пример'}
          </button>
        </div>
      </details>
    )
  }
  function answers(task: WorkshopTask) {
    if (task.kind === 'self')
      return field('Образец ответа', task.answers[0], (value) => (task.answers[0] = value), 3)
    if (task.kind === 'input')
      return field(
        'Допустимые ответы, каждый с новой строки',
        task.answers.join('\n'),
        (value) => (task.answers = value.split('\n')),
        2,
      )
    const options = task.options!
    return (
      <>
        <p>Отметьте все варианты, которые можно засчитать.</p>
        <div className="scene-options">
          {options.map((option, i) => {
            const index = task.answers.indexOf(option)
            const checked = index >= 0
            return (
              <div key={i}>
                {field('Вариант ' + (i + 1), option, (value) => {
                  options[i] = value
                  if (checked) task.answers[index] = value
                })}
                <div className="line">
                  <label>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!option.trim()}
                      onChange={() => {
                        if (checked) task.answers.splice(index, 1)
                        else task.answers.push(option)
                        commit()
                      }}
                    />
                    Верный ответ
                  </label>
                  {remove('вариант ' + (i + 1), options.length <= 2, () => {
                    options.splice(i, 1)
                    if (checked) task.answers.splice(index, 1)
                  })}
                </div>
              </div>
            )
          })}
        </div>
        <button
          onClick={() => {
            options.push('')
            commit()
          }}
        >
          Добавить вариант
        </button>
      </>
    )
  }
  function create() {
    const list = (data.workshops ??= [])
    list.push({
      unitId: unit.id,
      title: unit.title,
      goal: '',
      theory: '',
      source: '',
      examples: [blankLine()],
      dialogue: [blankLine(), blankLine()],
      tasks: [blankTask('choice')],
    })
    commit()
  }
  return (
    <section>
      <h2>Практикум</h2>
      <p>Дополнительные задания для всего раздела. Они не влияют на открытие уроков.</p>
      <label className="field">
        Раздел практикума
        <select value={unit.lessons[0].id} onChange={(e) => setActive(e.target.value)}>
          {data.units.map((u) => (
            <option key={u.id} value={u.lessons[0].id}>
              {u.emoji} {u.title}
            </option>
          ))}
        </select>
      </label>
      {!workshop ? (
        <button onClick={create}>Создать практикум</button>
      ) : (
        <>
          {field('Название практикума', workshop.title, (value) => (workshop.title = value))}
          {field('Цель', workshop.goal, (value) => (workshop.goal = value))}
          {field('Объяснение темы', workshop.theory, (value) => (workshop.theory = value), 4)}
          {field('Источник', workshop.source, (value) => (workshop.source = value))}
          {lines(workshop.examples)}
          {lines(workshop.dialogue, true)}
          <h3>Задания и ключи</h3>
          {workshop.tasks.map((task, i) => (
            <details key={i}>
              <summary>
                {i + 1}. {kinds[task.kind]}
                <small>{task.prompt}</small>
                <ChevronDown className="chevron" size={20} aria-hidden />
              </summary>
              <div className="settings">
                {field('Задание ' + (i + 1), task.prompt, (value) => (task.prompt = value), 2)}
                {answers(task)}
                {field('Объяснение ответа', task.explanation, (value) => (task.explanation = value), 2)}
                <button
                  disabled={workshop.tasks.length === 1}
                  onClick={() => {
                    workshop.tasks.splice(i, 1)
                    commit()
                  }}
                >
                  Удалить задание
                </button>
              </div>
            </details>
          ))}
          <div className="line">
            {(Object.keys(kinds) as WorkshopTask['kind'][]).map((kind) => (
              <button
                key={kind}
                onClick={() => {
                  workshop.tasks.push(blankTask(kind))
                  commit()
                }}
              >
                + {kinds[kind]}
              </button>
            ))}
          </div>
          {!published && (
            <button
              onClick={() => {
                if (confirm('Убрать новый практикум из черновика?')) {
                  data.workshops = data.workshops?.filter((w) => w !== workshop)
                  commit()
                }
              }}
            >
              Убрать новый практикум
            </button>
          )}
        </>
      )}
    </section>
  )
}

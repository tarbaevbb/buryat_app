import type { Content, UnitSpec } from '../data/course'
import { practiceFields } from './practiceFields'

interface Props {
  data: Content
  unit: UnitSpec
  setActive: (id: string) => void
  commit: () => void
  published: boolean
}

export function WorkshopEditor({ data, unit, setActive, commit, published }: Props) {
  const workshop = data.workshops?.find((w) => w.unitId === unit.id)
  const { field, lines, tasks, blankLine, blankTask } = practiceFields(commit)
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
          {tasks(workshop.tasks, true)}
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

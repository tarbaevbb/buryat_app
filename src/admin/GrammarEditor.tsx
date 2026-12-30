import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { Content } from '../data/course'
import type { GrammarLesson, GrammarSection } from '../data/types'
import { ids, makeId, type Bank } from './model'
import { practiceFields } from './practiceFields'

interface Props {
  data: Content
  base: Content
  published?: GrammarLesson[]
  selectedId?: string
  select: (id: string) => void
  commit: () => void
}

function binding(rule: GrammarLesson, bank: Bank, entryId: string, commit: () => void) {
  const list = ids(rule, bank)
  const index = list.indexOf(entryId)
  return (
    <input
      type="checkbox"
      checked={index >= 0}
      onChange={() => {
        if (index < 0) list.push(entryId)
        else list.splice(index, 1)
        commit()
      }}
    />
  )
}

interface CardProps {
  rules: GrammarLesson[]
  bank: Bank
  entryId: string
  commit: () => void
}

export function CardRules({ rules, bank, entryId, commit }: CardProps) {
  const [expanded, setExpanded] = useState(false)
  const linked = rules.filter((rule) => ids(rule, bank).includes(entryId))
  return (
    <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
      <summary>
        Ссылки на правила · {linked.length}
        <small>{linked.map((rule) => rule.title).join(' · ')}</small>
        <ChevronDown className="chevron" size={20} aria-hidden />
      </summary>
      {expanded && (
        <div className="settings grammar-links">
          {rules.map((rule) => (
            <label key={rule.id}>
              {binding(rule, bank, entryId, commit)}
              {rule.title}
            </label>
          ))}
        </div>
      )}
    </details>
  )
}

interface BankProps {
  data: Content
  rule: GrammarLesson
  bank: Bank
  commit: () => void
}

function LinkedCards({ data, rule, bank, commit }: BankProps) {
  const [query, setQuery] = useState('')
  const list = ids(rule, bank)
  const search = query.trim().toLowerCase()
  // Без фильтра показываем только привязанные карточки.
  const cards = data[bank].filter((item) =>
    search
      ? [item.bxr, item.ru, item.id].some((value) => value.toLowerCase().includes(search))
      : list.includes(item.id),
  )
  return (
    <details>
      <summary>
        {bank === 'vocab' ? 'Слова и выражения' : 'Предложения'} · {list.length}
        <small>
          {cards
            .slice(0, 3)
            .map((item) => item.bxr)
            .join(' · ')}
        </small>
        <ChevronDown className="chevron" size={20} aria-hidden />
      </summary>
      <div className="settings">
        <label className="field">
          {bank === 'vocab' ? 'Найти слово или выражение' : 'Найти предложение'}
          <input
            type="search"
            placeholder="Бурятский, русский или ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p>{search ? 'Найдено · ' + cards.length : 'Привязанные карточки · ' + list.length}</p>
        <div className="grammar-links">
          {cards.map((item) => (
            <label key={item.id}>
              {binding(rule, bank, item.id, commit)}
              {item.bxr} — {item.ru}
              {item.needsReview && ' · На проверке'}
              <small>{item.id}</small>
            </label>
          ))}
        </div>
      </div>
    </details>
  )
}

export function GrammarEditor({ data, base, published, selectedId, select, commit }: Props) {
  const rules = data.grammar ?? []
  const rule = rules.find((item) => item.id === selectedId) ?? rules[0]
  const { field, lines, tasks, blankLine, blankTask } = practiceFields(commit)
  const blankSection = (): GrammarSection => ({ title: '', text: '', examples: [blankLine()] })
  const groups = new Set(rules.flatMap((item) => (item.topic ? [item.topic] : [])))

  function create() {
    const id = makeId()
    data.grammar = [
      ...rules,
      {
        id,
        title: 'Новое правило',
        goal: '',
        source: '',
        sections: [blankSection()],
        tasks: [blankTask('choice')],
        vocabIds: [],
        sentenceIds: [],
      },
    ]
    select(id)
    commit()
  }

  function loadPublished() {
    if (rules.length || !published?.length) return
    const vocab = new Set(data.vocab.map((item) => item.id))
    const sentences = new Set(data.sentences.map((item) => item.id))
    data.grammar = structuredClone(published)
    for (const lesson of data.grammar) {
      lesson.vocabIds = lesson.vocabIds.filter((id) => vocab.has(id))
      lesson.sentenceIds = lesson.sentenceIds.filter((id) => sentences.has(id))
    }
    select(data.grammar[0].id)
    commit()
  }

  return (
    <section>
      <h2>Грамматика</h2>
      {!rules.length && !!published?.length && (
        <div className="my-3 rounded-xl bg-teal-50 p-4">
          <strong>В вашем черновике ещё нет грамматики</strong>
          <p>
            Можно скопировать правила из опубликованного курса. Ссылки появятся только у карточек, которые
            есть в вашем черновике. Остальные материалы сохранятся без изменений.
          </p>
          <button onClick={loadPublished}>Загрузить правила в черновик · {published.length}</button>
        </div>
      )}
      <div className="line">
        {rule && (
          <label className="field">
            Урок грамматики
            <select value={rule.id} onChange={(e) => select(e.target.value)}>
              {rules.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.topic && item.topic + ' · '}
                  {item.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <button onClick={create}>+ Урок грамматики</button>
      </div>
      {rule && (
        <div key={rule.id}>
          <div className="line">
            {field('Название правила', rule.title, (value) => (rule.title = value))}
            <label className="field">
              Общая тема · необязательно
              <input
                value={rule.topic ?? ''}
                list="grammar-topics"
                placeholder="Например, Падежи"
                onChange={(e) => {
                  if (e.target.value) rule.topic = e.target.value
                  else delete rule.topic
                  commit()
                }}
              />
              <datalist id="grammar-topics">
                {Array.from(groups, (name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </label>
          </div>
          <p>Уроки с одинаковой темой объединяются в каталоге. Для отдельного урока оставьте тему пустой.</p>
          {field('Цель', rule.goal, (value) => (rule.goal = value))}
          {field('Источник и страницы', rule.source, (value) => (rule.source = value), 2)}
          <h3>Правила и примеры</h3>
          {rule.sections.map((section, index) => (
            <div className="entry" key={index}>
              {field('Заголовок ' + (index + 1), section.title, (value) => (section.title = value))}
              {field('Объяснение правила ' + (index + 1), section.text, (value) => (section.text = value), 3)}
              {lines(section.examples)}
              {rule.sections.length > 1 && (
                <button
                  onClick={() => {
                    if (!confirm('Убрать объяснение и все его примеры?')) return
                    rule.sections.splice(index, 1)
                    commit()
                  }}
                >
                  Удалить объяснение {index + 1}
                </button>
              )}
            </div>
          ))}
          <button
            onClick={() => {
              rule.sections.push(blankSection())
              commit()
            }}
          >
            + Объяснение с примерами
          </button>
          {tasks(rule.tasks)}
          <h3>Ссылки из карточек</h3>
          <p>Найдите и отметьте нужные карточки. К одной карточке можно привязать несколько правил.</p>
          <LinkedCards data={data} rule={rule} bank="vocab" commit={commit} />
          <LinkedCards data={data} rule={rule} bank="sentences" commit={commit} />
          {!base.grammar?.some((item) => item.id === rule.id) && (
            <button
              onClick={() => {
                if (!confirm('Убрать новый урок грамматики и его ссылки из черновика?')) return
                data.grammar = rules.filter((item) => item !== rule)
                select(data.grammar[0]?.id ?? '')
                commit()
              }}
            >
              Убрать новый урок грамматики
            </button>
          )}
        </div>
      )}
    </section>
  )
}

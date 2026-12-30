import { canPracticeTyping, defaultUsageHeaders } from '../data/wordSettings'
import { spellingMasks } from '../data/exercises/spelling'
import { sceneFlags } from '../data/scenes'
import { VoiceEditor } from './VoiceEditor'
import { ChevronDown, Settings, SlidersHorizontal, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { courseImpact } from './courseImpact'
import { original, buildCourse, type Content } from '../data/course'
import type { ExerciseKind, Pos } from '../data/types'
import { generateExercises } from '../data/exercises'
import { addUnit, newLesson, changes, ids, makeId, type Bank } from './model'
import { validate } from './validate'
import { Preview } from './Preview'
import { Import } from './Import'
import { WorkshopEditor } from './WorkshopEditor'
import { GrammarEditor, CardRules } from './GrammarEditor'

export interface Snapshot {
  data: Content
  revision: string
}
const kinds: ExerciseKind[] = ['select', 'match', 'build']
const labels = { select: 'Выбор ответа', match: 'Пары', build: 'Сборка фразы' }
const pos = {
  noun: 'Существительное',
  verb: 'Глагол',
  adj: 'Прилагательное',
  adv: 'Наречие',
  phrase: 'Выражение',
  num: 'Числительное',
  pron: 'Местоимение',
  letter: 'Буква',
  sound: 'Звук',
}
const banks: Bank[] = ['vocab', 'sentences']
const key = (base: Snapshot) => 'draft:' + base.revision

interface Workspace {
  uploadVoice: (file: string, blob: Blob) => Promise<void>
  analytics?: React.ReactNode
  reports?: React.ReactNode
  users?: React.ReactNode
  saveDraft: (data: Content, revision: string) => Promise<string>
  logout: () => void
  email: string
  roleLabel: string
}

export function Editor({ initial, workspace }: { initial: Snapshot; workspace?: Workspace }) {
  const storage = workspace ? sessionStorage : localStorage
  const draftKey = (snapshot: Snapshot) =>
    workspace ? `cloud:${workspace.email} · ${workspace.roleLabel}:${key(snapshot)}` : key(snapshot)
  const [base, setBase] = useState(initial)
  const [draft, setDraft] = useState<Content>(() => {
    const saved: Content | null = JSON.parse(storage.getItem(draftKey(initial)) ?? 'null')
    // Старый черновик той же ревизии может ещё не содержать раздела грамматики.
    if (saved && !saved.grammar && initial.data.grammar) saved.grammar = initial.data.grammar
    return saved ?? initial.data
  })
  const [active, setActive] = useState(draft.units[0].lessons[0].id)
  const [ruleId, setRuleId] = useState(draft.grammar?.[0]?.id)
  const [view, show] = useState('Урок')
  const [query, search] = useState('')
  const [notice, tell] = useState('')
  const [busy, block] = useState(false)
  // Обработчики меняют только копию текущего снимка.
  const data = structuredClone(draft)
  const unit = data.units.find((u) => u.lessons.some((l) => l.id === active))!
  const l = unit.lessons.find((l) => l.id === active)!
  const course = buildCourse(data)
  const lesson = course.lessons.find((x) => x.id === active)!
  const tasks = generateExercises(active, 10, {}, course)
  const diff = changes(base.data, data)
  const errors = view === 'Сохранение' ? validate(data, base.data) : []
  function commit() {
    setDraft(data)
    tell('')
    if (changes(base.data, data).length) storage.setItem(draftKey(base), JSON.stringify(data))
    else storage.removeItem(draftKey(base))
  }
  function open(id: string) {
    setActive(id)
    show('Урок')
    search('')
  }
  async function save() {
    block(true)
    try {
      if (workspace) {
        const revision = await workspace.saveDraft(data, base.revision)
        storage.removeItem(draftKey(base))
        setBase({ data, revision })
        tell('Личный черновик сохранён в облаке. Курс учеников не изменился.')
        show('Урок')
        return
      }
      const res = await fetch('/api/course', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-editor': '1' },
        body: JSON.stringify({ revision: base.revision, data }),
      })
      const result = await res.json()
      if (!res.ok) throw Error(result.error)
      storage.removeItem(draftKey(base))
      setBase({ data, revision: result.revision })
      tell('Сохранено в проекте. ' + (result.path ?? ''))
      show('Урок')
    } catch (e) {
      tell(String(e))
    } finally {
      block(false)
    }
  }
  function field(label: string, value: string, onChange: (value: string) => void) {
    return (
      <label className="field">
        {label}
        <input
          value={value}
          onChange={(e) => {
            onChange(e.target.value)
            commit()
          }}
        />
      </label>
    )
  }
  function drag<T>(list: T[], i: number, group: string) {
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => e.dataTransfer.setData(group, String(i)),
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: (e: React.DragEvent) => {
        const from = e.dataTransfer.getData(group)
        if (from === '') return
        list.splice(i, 0, ...list.splice(Number(from), 1))
        commit()
      },
    }
  }
  function entries(bank: Bank, inline: boolean) {
    const list = ids(l, bank)
    const items = inline
      ? list.map((id) => data[bank].find((v) => v.id === id)!)
      : data[bank].filter(
          (v) =>
            (view !== 'На проверке' || v.needsReview) &&
            (v.bxr + ' ' + v.ru).toLowerCase().includes(query.toLowerCase()),
        )
    return (
      <section key={bank}>
        <div className="line">
          <h2>
            {bank === 'vocab' ? 'Словарь' : 'Предложения'} · {items.length}
          </h2>
          {inline && (
            <button
              onClick={() => {
                show(bank === 'vocab' ? 'Словарь' : 'Предложения')
                search('')
              }}
            >
              Выбрать
            </button>
          )}
          <button
            onClick={() => {
              const item = { id: makeId(), bxr: '', ru: '', tags: [] }
              if (bank === 'vocab') data.vocab.unshift({ ...item, pos: 'phrase' })
              else data.sentences.unshift(item)
              list.push(item.id)
              search('')
              commit()
              show('Урок')
            }}
          >
            + Создать в уроке
          </button>
        </div>
        <p>Отметьте «На проверке», чтобы временно скрыть запись от учеников.</p>
        {items.map((v) => {
          const used = data.units
            .flatMap((u) => u.lessons)
            .filter(
              (x) =>
                ids(x, bank).includes(v.id) ||
                (bank === 'vocab' && x.scenes?.some((s) => s.partnerId === v.id || s.choices.includes(v.id))),
            )
          const word = bank === 'vocab' ? data.vocab.find((w) => w.id === v.id) : undefined
          return (
            <div className="entry" key={v.id}>
              <div className="line">
                {field('Бурятский', v.bxr, (x) => (v.bxr = x))}
                {field('Русский', v.ru, (x) => (v.ru = x))}
                <button
                  onClick={() => {
                    if (list.includes(v.id)) {
                      list.splice(list.indexOf(v.id), 1)
                      if (word && l.spelling) delete l.spelling[v.id]
                    } else list.push(v.id)
                    commit()
                  }}
                >
                  {list.includes(v.id) ? 'Убрать из урока' : '+ В урок'}
                </button>
              </div>
              <div className="line">
                <label>
                  <input
                    type="checkbox"
                    checked={!!v.needsReview}
                    onChange={(e) => {
                      v.needsReview = e.target.checked
                      commit()
                    }}
                  />{' '}
                  На проверке
                </label>
                <small>
                  {used.length
                    ? 'Используется в уроках · ' + used.map((u) => u.title).join(' · ')
                    : 'Пока нет в уроках'}
                </small>
              </div>
              <label className="field">
                Пояснение к ответу · необязательно
                <input
                  value={v.explanation ?? ''}
                  maxLength={500}
                  placeholder="Что поможет ученику запомнить правильный ответ?"
                  onChange={(e) => {
                    if (e.target.value) v.explanation = e.target.value
                    else delete v.explanation
                    commit()
                  }}
                />
              </label>
              {bank === 'sentences' && !('pos' in v) && !v.ruDistractors &&
                field('Слово для ввода вместо сборки · как во фразе, без знаков препинания', v.gapWord ?? '', (value) => {
                  if (value) v.gapWord = value
                  else {
                    delete v.gapWord
                    delete v.gapAlternatives
                  }
                })}
              {bank === 'sentences' && !('pos' in v) && v.gapWord &&
                field('Другие верные ответы для этого пропуска · через |', v.gapAlternatives?.join('|') ?? '', (value) => {
                  if (value) v.gapAlternatives = value.split('|').map((word) => word.trim())
                  else delete v.gapAlternatives
                })}
              {bank === 'sentences' && !('pos' in v) && !v.gapWord &&
                field('Выбор перевода · 2–3 неверных варианта через |', v.ruDistractors?.join('|') ?? '', (value) => {
                  if (value) v.ruDistractors = value.split('|')
                  else delete v.ruDistractors
                })}
              <VoiceEditor
                text={v.bxr}
                recording={v.recording}
                upload={workspace?.uploadVoice}
                block={block}
                attach={(clip) => {
                  if (clip) v.recording = clip
                  else delete v.recording
                  commit()
                }}
              />
              {!!data.grammar?.length && (
                <CardRules rules={data.grammar} bank={bank} entryId={v.id} commit={commit} />
              )}
              {word && (
                <details>
                  <summary>
                    <SlidersHorizontal size={18} aria-hidden="true" />
                    <span>Настройки слова</span>
                    <small>
                      {pos[word.pos]}
                      {word.ruAlternatives?.length ? ' · ещё переводов ' + word.ruAlternatives.length : ''}
                    </small>
                    <ChevronDown className="chevron" size={20} aria-hidden="true" />
                  </summary>
                  <div className="settings">
                    <label className="field">
                      Часть речи
                      <select
                        value={word.pos}
                        onChange={(e) => {
                          word.pos = e.target.value as Pos
                          commit()
                        }}
                      >
                        {Object.entries(pos).map(([id, title]) => (
                          <option key={id} value={id}>
                            {title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>Помогает подобрать варианты ответа той же части речи.</p>
                    {list.includes(word.id) && (
                      <label className="field">
                        Пропуск в этом уроке
                        <select
                          value={l.spelling?.[word.id] ?? ''}
                          onChange={(e) => {
                            if (e.target.value) {
                              l.spelling = { ...l.spelling, [word.id]: e.target.value }
                            } else if (l.spelling) delete l.spelling[word.id]
                            commit()
                          }}
                        >
                          <option value="">Без пропуска</option>
                          {Array.from(spellingMasks(word.bxr), ([answer, mask]) => (
                            <option key={answer} value={answer}>{mask} · {answer}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <h3>Тренажёр</h3>
                    {(canPracticeTyping(word) || word.typingAlternatives) && (
                      <>
                        {field('Другие ответы на бурятском для ввода слова · через |', word.typingAlternatives?.join('|') ?? '', (value) => {
                          if (value) word.typingAlternatives = value.split('|').map((x) => x.trim())
                          else delete word.typingAlternatives
                        })}
                        <p>Варианты действуют в задании «Ввод с клавиатуры» при переводе с русского.</p>
                      </>
                    )}
                    {field('Эмодзи для задания «Слова в картинках»', word.picture?.emoji ?? '', (value) => {
                      if (value) word.picture = { text: word.bxr, emoji: value }
                      else delete word.picture
                    })}
                    {word.picture && word.picture.text !== word.bxr && (
                      <p role="alert">Слово изменилось. Удалите эмодзи или введите его заново.</p>
                    )}
                    <h3>Допустимые переводы</h3>
                    <p>Каждый вариант засчитывается как правильный при переводе на русский.</p>
                    {word.ruAlternatives?.map((value, i) => (
                      <div className="line" key={i}>
                        <input
                          aria-label={'Допустимый перевод ' + (i + 1)}
                          placeholder="Введите перевод"
                          value={value}
                          aria-invalid={!value.trim()}
                          onChange={(e) => {
                            word.ruAlternatives![i] = e.target.value
                            commit()
                          }}
                        />
                        <button
                          aria-label={'Удалить перевод ' + (i + 1)}
                          onClick={() => {
                            word.ruAlternatives!.splice(i, 1)
                            if (!word.ruAlternatives!.length) delete word.ruAlternatives
                            commit()
                          }}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    {word.ruAlternatives?.some((x) => !x.trim()) && (
                      <p role="alert">Заполните или удалите пустой перевод.</p>
                    )}
                    <button
                      className="addTranslation"
                      onClick={(e) => {
                        const container = e.currentTarget.parentElement
                        const variants = (word.ruAlternatives ??= [])
                        variants.push('')
                        commit()
                        requestAnimationFrame(() =>
                          container
                            ?.querySelectorAll<HTMLInputElement>('.line input')
                            .item(variants.length - 1)
                            ?.focus(),
                        )
                      }}
                    >
                      <Plus size={16} aria-hidden="true" />
                      Добавить перевод
                    </button>
                    <strong>Таблица примеров на карточке</strong>
                    {!!word.usageExamples?.length && (
                      <div className="line">
                        {defaultUsageHeaders(word).map((title, i) => (
                          <div key={i}>
                            {field('Заголовок ' + (i + 1), word.usageHeaders?.[i] ?? title, (value) => {
                              const headers = (word.usageHeaders ??= defaultUsageHeaders(word))
                              headers[i] = value
                              if (defaultUsageHeaders(word).every((label, j) => headers[j] === label))
                                delete word.usageHeaders
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                    {word.usageExamples?.map((row, i) => (
                      <div className="line" key={i}>
                        {row.grammaticalCase !== undefined && field('Падеж', row.grammaticalCase, (x) => (row.grammaticalCase = x))}
                        {row.situation !== undefined && field(row.grammaticalCase !== undefined ? 'Вопрос' : 'Ситуация', row.situation, (x) => (row.situation = x))}
                        {field(row.usageNote !== undefined ? 'Слово' : row.situation === undefined ? 'Часть' : 'Бурятский', row.bxr, (x) => (row.bxr = x))}
                        {field(row.situation === undefined ? 'Значение' : 'Перевод', row.ru, (x) => (row.ru = x))}
                        {row.usageNote !== undefined && field('Особенность', row.usageNote, (x) => (row.usageNote = x))}
                        <button
                          aria-label={'Удалить пример ' + (i + 1)}
                          onClick={() => {
                            word.usageExamples!.splice(i, 1)
                            if (!word.usageExamples!.length) {
                              delete word.usageExamples
                              delete word.usageHeaders
                            }
                            commit()
                          }}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                    <button
                      className="addTranslation"
                      onClick={() => {
                        const rows = (word.usageExamples ??= [])
                        const empty = { bxr: '', ru: '' }
                        if (rows[0]?.usageNote !== undefined) rows.push({ ...empty, usageNote: '' })
                        else if (rows[0]?.grammaticalCase !== undefined) rows.push({ ...empty, grammaticalCase: '', situation: '' })
                        else if (rows.length && rows[0].situation === undefined) rows.push(empty)
                        else rows.push({ ...empty, situation: '' })
                        commit()
                      }}
                    >
                      <Plus size={16} aria-hidden="true" />
                      Добавить пример
                    </button>
                    {field('Заметка для редактора', word.note ?? '', (x) => (word.note = x))}
                    <p>Ученики эту заметку не видят.</p>
                  </div>
                </details>
              )}
            </div>
          )
        })}
      </section>
    )
  }
  if (view === 'Просмотр')
    return <Preview tasks={tasks} course={course} lesson={lesson} close={() => show('Урок')} />
  return (
    <fieldset className="editor" disabled={busy}>
      <aside>
        <h1>Буряад хэлэн</h1>
        <small>Редактор курса</small>
        {workspace && (
          <>
            <small>
              <span className="block wrap-anywhere">{workspace.email}</span>
              <span className="block">{workspace.roleLabel}</span>
            </small>
            <button
              onClick={() => {
                if (diff.length && !confirm('Выйти и удалить несохранённые изменения в этой вкладке?')) return
                storage.removeItem(draftKey(base))
                workspace.logout()
              }}
            >
              Выйти
            </button>
          </>
        )}
        {data.units.map((u, i) => (
          <div key={u.id}>
            <button className="unit" {...drag(data.units, i, 'units')} onClick={() => open(u.lessons[0].id)}>
              {u.emoji} {u.title}
            </button>
            {u === unit &&
              u.lessons.map((x, j) => (
                <button
                  key={x.id}
                  {...(x.kind === 'review' ? {} : drag(u.lessons, j, u.id))}
                  className={x === l ? 'active' : ''}
                  onClick={() => open(x.id)}
                >
                  {j + 1}. {x.title}
                </button>
              ))}
            {u === unit && (
              <button
                onClick={() => {
                  const added = newLesson()
                  unit.lessons.splice(-1, 0, added)
                  commit()
                  open(added.id)
                }}
              >
                + Урок
              </button>
            )}
          </div>
        ))}
        <button
          onClick={() => {
            const u = addUnit(data)
            commit()
            open(u.lessons[0].id)
          }}
        >
          + Раздел
        </button>
        <small>Перетащите раздел или урок, чтобы изменить порядок.</small>
      </aside>
      <main>
        <header className="line">
          {['Урок', 'Практикум', 'Грамматика', 'Словарь', 'Предложения', 'На проверке', 'Импорт'].map((tab) => (
            <button
              key={tab}
              className={view === tab ? 'active' : ''}
              onClick={() => {
                show(tab)
                search('')
              }}
            >
              {tab}
            </button>
          ))}
          {workspace?.reports && (
            <button className={view === 'Сообщения' ? 'active' : ''} onClick={() => show('Сообщения')}>
              Сообщения
            </button>
          )}
          {workspace?.analytics && (
            <button className={view === 'Аналитика' ? 'active' : ''} onClick={() => show('Аналитика')}>
              Аналитика
            </button>
          )}
          {workspace?.users && (
            <button className={view === 'Пользователи' ? 'active' : ''} onClick={() => show('Пользователи')}>
              Пользователи
            </button>
          )}
          <button className="primary" onClick={() => show('Сохранение')}>
            Изменения · {diff.length}
          </button>
        </header>
        {view !== 'Сообщения' && view !== 'Аналитика' && view !== 'Пользователи' && notice && (
          <p role="status">{notice}</p>
        )}
        {!['Сообщения', 'Аналитика', 'Пользователи', 'Практикум', 'Грамматика'].includes(view) && (
          <p>
            {unit.title} / {l.title}
          </p>
        )}
        {view === 'Сообщения' ? (
          workspace?.reports
        ) : view === 'Аналитика' ? (
          workspace?.analytics
        ) : view === 'Пользователи' ? (
          workspace?.users
        ) : view === 'Сохранение' ? (
          <section>
            <h2>{workspace ? 'Личный черновик в облаке' : 'Сохранение в проект'}</h2>
            {workspace && (
              <p>Изменения видны только вам. Ученики продолжат заниматься по опубликованной версии.</p>
            )}
            <h3>Влияние на прогресс</h3>
            <p>Пройденные уроки сохранятся. На карте откроется первый непройденный урок в новом порядке.</p>
            {courseImpact(workspace ? original : base.data, data).map((message, i) => (
              <p className="rounded-lg bg-amber-50 p-3" key={i}>
                {message}
              </p>
            ))}
            {errors.map((x, i) => (
              <p role="alert" key={i}>
                {x}
              </p>
            ))}
            {diff.map((x, i) => (
              <p key={i}>{x}</p>
            ))}
            <div className="line">
              {workspace && (
                <button
                  type="button"
                  onClick={() => {
                    const link = document.createElement('a')
                    link.download = 'course-draft.json'
                    link.href = URL.createObjectURL(
                      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
                    )
                    link.click()
                    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
                  }}
                >
                  Скачать JSON
                </button>
              )}
              <button className="primary" disabled={!diff.length || !!errors.length} onClick={save}>
                {workspace ? 'Сохранить черновик' : 'Сохранить курс'}
              </button>
              <button
                onClick={() => {
                  if (confirm('Сбросить все изменения черновика?')) {
                    storage.removeItem(draftKey(base))
                    setDraft(base.data)
                    open(base.data.units[0].lessons[0].id)
                  }
                }}
              >
                Сбросить черновик
              </button>
            </div>
          </section>
        ) : view === 'Грамматика' ? (
          <GrammarEditor
            data={data}
            base={base.data}
            published={workspace ? original.grammar : undefined}
            selectedId={ruleId}
            select={setRuleId}
            commit={commit}
          />
        ) : view === 'Практикум' ? (
          <WorkshopEditor
            key={unit.id}
            data={data}
            unit={unit}
            published={!!base.data.workshops?.some((w) => w.unitId === unit.id)}
            setActive={setActive}
            commit={commit}
          />
        ) : view === 'Импорт' ? (
          <Import data={data} lesson={l} done={commit} />
        ) : view !== 'Урок' ? (
          <>
            <input
              placeholder="Поиск по слову или переводу"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {banks
              .filter((b) => view === 'На проверке' || view === (b === 'vocab' ? 'Словарь' : 'Предложения'))
              .map((b) => entries(b, false))}
          </>
        ) : (
          <>
            <section>
              <details>
                <summary>
                  <Settings size={18} aria-hidden="true" />
                  <span>Настройки раздела</span>
                  <small>{unit.title}</small>
                  <ChevronDown className="chevron" size={20} aria-hidden="true" />
                </summary>
                <div className="settings">
                  <p>Название и описание видны на карте обучения. Изменения относятся ко всему разделу.</p>
                  <div className="line">
                    {field('Раздел', unit.title, (x) => (unit.title = x))}
                    {field('Бурятский', unit.titleBxr, (x) => (unit.titleBxr = x))}
                  </div>
                  {field('Описание', unit.description, (x) => (unit.description = x))}
                </div>
              </details>
              <div className="line">
                {field('Название урока', l.title, (x) => (l.title = x))}
                {field('Бурятский', l.titleBxr, (x) => (l.titleBxr = x))}
              </div>
              {field('Цель урока', l.goal ?? '', (x) => (l.goal = x || undefined))}
              <div className="line">
                <strong>Новых слов · {lesson.newVocabIds.length}</strong>
                <small>Повторение · {lesson.vocabIds.length - lesson.newVocabIds.length}</small>
                <button className="primary" disabled={!tasks.length} onClick={() => show('Просмотр')}>
                  ▶ Пройти урок · {tasks.length}
                </button>
              </div>
              <h3>Типы заданий</h3>
              <div className="taskKinds">
                {kinds.map((k) => (
                  <label key={k}>
                    <input
                      type="checkbox"
                      checked={(l.exerciseKinds ?? kinds).includes(k)}
                      onChange={(e) => {
                        const set = new Set(l.exerciseKinds ?? kinds)
                        if (e.target.checked) set.add(k)
                        else set.delete(k)
                        l.exerciseKinds = [...set]
                        commit()
                      }}
                    />{' '}
                    <strong>{labels[k]}</strong>
                    <small>
                      {k === 'select'
                        ? 'Выбрать перевод, вставить буквы или ответить собеседнику.'
                        : k === 'match'
                          ? 'Соединить слова с переводами. Нужны хотя бы три однозначные пары.'
                          : 'Составить предложение из перемешанных слов.'}
                    </small>
                    {k === 'build' &&
                      (l.exerciseKinds ?? kinds).includes(k) &&
                      !tasks.some((t) => t.kind === 'build') && (
                        <small className="hint">
                          {l.sentenceIds.length
                            ? 'Нет подходящих фраз. Проверьте длину и статус предложений.'
                            : 'Добавьте в блок «Предложения» фразу из двух или более слов.'}
                        </small>
                      )}
                    {k === 'select' &&
                      !!l.scenes?.length &&
                      !l.exerciseKinds?.includes(k) &&
                      l.exerciseKinds && <small className="hint">Для диалогов включите выбор ответа.</small>}
                  </label>
                ))}
              </div>
            </section>
            <section>
              <h2>Ситуации и диалоги</h2>
              <p>
                Отметьте все подходящие реплики. Ученику достаточно выбрать одну из них.
                При прохождении варианты перемешиваются.
              </p>
              {l.scenes?.map((s, i) => {
                const flags = sceneFlags(s)
                function choice(label: string, value: string, change: (id: string) => void) {
                  return (
                    <label className="field">
                      {label}
                      <select
                        value={value}
                        onChange={(e) => {
                          change(e.target.value)
                          commit()
                        }}
                      >
                        <option value="">—</option>
                        {data.vocab.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.bxr} · {v.ru}
                          </option>
                        ))}
                      </select>
                    </label>
                  )
                }
                return (
                  <div key={i} className="entry">
                    {field('Ситуация ' + (i + 1), s.prompt, (x) => (s.prompt = x))}
                    {choice(
                      'Реплика собеседника для диалога',
                      s.partnerId ?? '',
                      (x) => (s.partnerId = x || undefined),
                    )}
                    {field('Пояснение к ситуации', s.explanation ?? '', (x) => (s.explanation = x || undefined))}
                    <label className="field">
                      Циферблат
                      <select
                        value={s.clockHour ?? ''}
                        onChange={(event) => {
                          s.clockHour = Number(event.target.value) || undefined
                          commit()
                        }}
                      >
                        <option value="">Без часов</option>
                        {Array.from({ length: 12 }, (_, i) => (
                          <option key={i} value={i + 1}>{i + 1}:00</option>
                        ))}
                      </select>
                    </label>
                    <div className="scene-options">
                      {s.choices.map((id, j) => (
                        <div key={j}>
                          {choice('Вариант ' + (j + 1), id, (x) => (s.choices[j] = x))}
                          <label>
                            <input
                              type="checkbox"
                              aria-label={`Правильный ответ · ситуация ${i + 1}, вариант ${j + 1}`}
                              checked={flags[j] ?? false}
                              onChange={(event) => {
                                s.correct = s.choices.map((_, k) => k === j ? event.target.checked : !!flags[k])
                                delete s.acceptedCount
                                commit()
                              }}
                            />
                            Правильный ответ
                          </label>
                        </div>
                      ))}
                    </div>
                    {!flags.some(Boolean) && <p role="alert">Отметьте хотя бы один правильный ответ.</p>}
                    {flags.every(Boolean) && <p role="alert">Оставьте хотя бы один неверный вариант.</p>}
                    <button
                      onClick={() => {
                        l.scenes!.splice(i, 1)
                        commit()
                      }}
                    >
                      Удалить ситуацию
                    </button>
                  </div>
                )
              })}
              <button
                onClick={() => {
                  ;(l.scenes ??= []).push({ prompt: '', choices: ['', '', ''], correct: [false, false, false] })
                  commit()
                }}
              >
                + Ситуация
              </button>
            </section>
            {banks.map((b) => entries(b, true))}
          </>
        )}
      </main>
    </fieldset>
  )
}

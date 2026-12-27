import { dueDay, wordLevel } from '../lib/wordSchedule'
import { useToday } from '../hooks/useToday'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, ChevronDown, Circle, RefreshCw, Search, Star } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { normalize } from '../lib/normalize'
import { knownWords, weakWords } from '../lib/srs'
import { readFavorites, saveFavorites } from '../lib/favorites'
import { useProgress } from '../store/progressStore'
import { useBackButton } from '../telegram/hooks'
import { DictionaryCard } from '../components/DictionaryCard'

function toggled(ids: Set<string>, id: string) {
  const next = new Set(ids)
  if (ids.has(id)) next.delete(id)
  else next.add(id)
  return next
}

function selectionUrl(ids: string[]) {
  return '/review?' + new URLSearchParams({ list: 'selected', words: ids.join(',') })
}

export function WordListScreen({ kind }: { kind: 'known' | 'weak' }) {
  const today = useToday()
  const known = kind === 'known'
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [favorites, setFavorites] = useState(readFavorites)
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const back = useCallback(() => {
    if (selected) setSelected(null)
    else if (open) setOpen(null)
    else if (onlyFavorites) setOnlyFavorites(false)
    else if (location.state?.fromProfile) navigate(-1)
    else navigate('/profile', { replace: true })
  }, [location.state, navigate, selected, open, onlyFavorites])
  useBackButton(true, back)
  useEffect(() => {
    document.scrollingElement?.scrollTo(0, 0)
  }, [])

  const stats = useProgress((s) => s.wordStats)
  const words = useMemo(() => (known ? knownWords(stats) : weakWords(stats)), [known, stats])
  const [query, setQuery] = useState('')
  const search = normalize(query)
  const available = words.filter(({ item }) => item && !item.needsReview)
  const starred = available.filter(({ id }) => favorites.has(id))
  const source = onlyFavorites ? starred : words
  const visible = source.filter(
    ({ item }) =>
      !search ||
      (item &&
        !item.needsReview &&
        [item.bxr, item.ru, ...(item.ruAlternatives ?? [])].some((text) => normalize(text).includes(search))),
  )
  const chosen = selected ? available.filter(({ id }) => selected.has(id)) : starred
  const custom = selected || onlyFavorites
  const review = custom ? selectionUrl(chosen.map(({ id }) => id)) : '/review?list=' + kind
  const backLabel = selected
    ? 'Отменить выбор'
    : open
      ? 'Свернуть карточку'
      : onlyFavorites
        ? 'Все слова'
        : 'Назад в профиль'

  function toggleFavorite(id: string) {
    const next = toggled(favorites, id)
    setFavorites(next)
    setSaveFailed(!saveFavorites(next))
    if (onlyFavorites && favorites.has(id)) setOpen(null)
  }

  return (
    <main className="pt-safe px-4 pb-6">
      <div className="sticky top-0 z-10 bg-tg-bg pb-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={backLabel}
            onClick={back}
            className="-ml-2 flex size-11 items-center justify-center rounded-full active:bg-tg-secondary-bg"
          >
            <ArrowLeft size={22} />
          </button>
          <h1 className="flex-1 text-xl font-black">{known ? 'Изученные слова' : 'Слабые слова'}</h1>
          <span
            className="rounded-xl bg-tg-secondary-bg px-3 py-1 text-sm font-bold tabular-nums"
            aria-live="polite"
          >
            {search ? visible.length + ' из ' + source.length : source.length}
          </span>
        </div>
        {words.length > 0 && (
          <label className="mt-2 flex items-center gap-2 rounded-2xl bg-tg-secondary-bg px-3 focus-within:ring-2 focus-within:ring-sky">
            <Search className="shrink-0 text-tg-hint" size={18} aria-hidden />
            <input
              type="search"
              aria-label="Поиск по слову или переводу"
              placeholder="Слово или перевод"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setOpen(null)
              }}
              className="min-w-0 flex-1 bg-transparent py-3 outline-none"
            />
          </label>
        )}
        {available.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
            <button
              type="button"
              aria-pressed={onlyFavorites}
              onClick={() => {
                setOnlyFavorites(!onlyFavorites)
                setOpen(null)
              }}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 aria-pressed:bg-gold/15"
            >
              <Star size={17} className="fill-gold text-gold-shadow" aria-hidden />
              Избранное · {starred.length}
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-tg-link"
              onClick={() => {
                setSelected(selected ? null : new Set())
                setOpen(null)
              }}
            >
              {selected ? 'Отмена' : 'Выбрать'}
            </button>
          </div>
        )}
        {selected &&
          (chosen.length ? (
            <Link
              to={review}
              state={{ fromDictionary: true }}
              className="block rounded-xl bg-brand/10 p-3 text-center text-sm font-bold"
            >
              Повторить выбранные · {chosen.length}
            </Link>
          ) : (
            <p className="text-sm">Отметьте слова для тренировки</p>
          ))}
        {saveFailed && (
          <p role="status" className="text-sm">
            Не удалось сохранить избранное на устройстве.
          </p>
        )}
      </div>
      {words.length === 0 ? (
        <div className="mt-8 text-center">
          <CheckCircle2 className="mx-auto mb-3 text-brand" size={40} aria-hidden />
          <p className="font-bold">{known ? 'Изученных слов пока нет' : 'Слабых слов пока нет'}</p>
          <p className="mt-2 text-sm">
            {known
              ? 'Выполните первое задание, чтобы добавить слова в список.'
              : 'Здесь появятся слова, в которых вы ошиблись.'}
          </p>
          <Link className="mt-4 inline-block p-2 font-bold text-tg-link" to="/">
            К урокам
          </Link>
        </div>
      ) : (
        <>
          {!search && !selected && (
            <div className="mb-4">
              <p className="text-sm leading-relaxed">
                {onlyFavorites
                  ? 'Избранное хранится на этом устройстве.'
                  : known
                    ? 'Нажмите на слово, чтобы открыть карточку. Звёздочка добавит его в избранное.'
                    : 'После успешной проверки в назначенный день слово уйдёт из этого списка.'}
              </p>
              {available.length > 0 && source.length > 0 && (
                <Link
                  to={review}
                  state={{ fromDictionary: true }}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand/10 px-4 py-3 text-sm font-bold"
                >
                  <RefreshCw size={16} className="text-brand" aria-hidden />
                  {onlyFavorites ? 'Повторить избранное' : 'Перейти к повторению'}
                </Link>
              )}
            </div>
          )}
          {onlyFavorites && !starred.length ? (
            <div className="mt-6 text-center">
              <p className="font-bold">В этом списке пока нет избранных слов</p>
              <button
                type="button"
                onClick={() => setOnlyFavorites(false)}
                className="p-3 font-bold text-tg-link"
              >
                Вернуться к списку
              </button>
            </div>
          ) : visible.length === 0 ? (
            <div className="mt-6 text-center">
              <p className="font-bold">Ничего не найдено</p>
              <button type="button" onClick={() => setQuery('')} className="p-3 font-bold text-tg-link">
                Сбросить поиск
              </button>
            </div>
          ) : (
            <ul
              aria-label={known ? 'Список изученных слов' : 'Список слабых слов'}
              className="divide-y divide-tg-secondary-bg rounded-2xl border-2 border-tg-secondary-bg"
            >
              {visible.map(({ id, item, stat }) => {
                if (!item || item.needsReview)
                  return (
                    <li key={id} className="p-4 text-sm text-tg-hint">
                      Слово недоступно в текущем курсе
                    </li>
                  )
                const expanded = open === id
                const favorite = favorites.has(id)
                const due = dueDay(stat)
                return (
                  <li key={id}>
                    <div className="flex items-center px-1">
                      {!selected && (
                        <button
                          type="button"
                          className="flex size-11 shrink-0 items-center justify-center"
                          aria-label={
                            (favorite ? 'Убрать из избранного ' : 'Добавить в избранное ') + item.bxr
                          }
                          onClick={() => toggleFavorite(id)}
                        >
                          <Star
                            aria-hidden
                            size={20}
                            className={favorite ? 'fill-gold text-gold-shadow' : 'text-tg-hint'}
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-expanded={selected ? undefined : expanded}
                        aria-controls={expanded ? 'word-' + id : undefined}
                        aria-pressed={selected ? selected.has(id) : undefined}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-xl py-3 pr-2 text-left aria-pressed:bg-brand/10"
                        onClick={() =>
                          selected ? setSelected(toggled(selected, id)) : setOpen(expanded ? null : id)
                        }
                      >
                        {selected &&
                          (selected.has(id) ? (
                            <CheckCircle2 aria-hidden size={20} className="ml-2 shrink-0 text-brand" />
                          ) : (
                            <Circle aria-hidden size={20} className="ml-2 shrink-0 text-tg-hint" />
                          ))}
                        <span className="min-w-0 flex-1 break-words">
                          <span className="block text-xs font-semibold text-tg-hint">
                            {wordLevel(stat)} ·{' '}
                            <span className="inline-block">
                              {due <= today
                                ? 'Повторить сегодня'
                                : 'Повторить ' +
                                  new Date(due + 'T00:00:00').toLocaleDateString('ru', {
                                    day: 'numeric',
                                    month: 'short',
                                  })}
                            </span>
                          </span>
                          <span lang="bxr" className="block text-lg font-black">
                            {item.bxr}
                          </span>
                          <span className="block text-sm opacity-80">
                            {[...new Set([...item.ru.split(' / '), ...(item.ruAlternatives ?? [])])].join(', ')}
                          </span>
                        </span>
                        <span className="shrink-0 text-right text-xs font-semibold tabular-nums">
                          {stat.errors > 0 ? (
                            <span className="block rounded-lg bg-danger/10 px-2 py-1">
                              Ошибок — {stat.errors}
                            </span>
                          ) : (
                            <span className="block rounded-lg bg-brand/10 px-2 py-1">Без ошибок</span>
                          )}
                          <span className="mt-1 block pr-2 opacity-70">Ответов — {stat.seen}</span>
                        </span>
                        {!selected && (
                          <ChevronDown
                            aria-hidden
                            size={16}
                            className={'shrink-0 text-tg-hint ' + (expanded ? 'rotate-180' : '')}
                          />
                        )}
                      </button>
                    </div>
                    {expanded && <DictionaryCard word={item} stat={stat} review={selectionUrl([id])} />}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </main>
  )
}

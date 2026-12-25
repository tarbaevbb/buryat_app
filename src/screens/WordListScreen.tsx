import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, RefreshCw, Search } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { normalize } from '../lib/normalize'
import { knownWords, weakWords } from '../lib/srs'
import { useProgress } from '../store/progressStore'
import { useBackButton } from '../telegram/hooks'

export function WordListScreen({ kind }: { kind: 'known' | 'weak' }) {
  const known = kind === 'known'
  const navigate = useNavigate()
  const location = useLocation()
  const back = useCallback(() => {
    if (location.state?.fromProfile) navigate(-1)
    else navigate('/profile', { replace: true })
  }, [location.state, navigate])
  useBackButton(true, back)
  useEffect(() => {
    document.scrollingElement?.scrollTo(0, 0)
  }, [])

  const stats = useProgress((s) => s.wordStats)
  const words = useMemo(() => known ? knownWords(stats) : weakWords(stats), [known, stats])
  const [query, setQuery] = useState('')
  const search = normalize(query)
  const visible = words.filter(({ item }) =>
    !search || (item && !item.needsReview &&
      [item.bxr, item.ru, ...(item.ruAlternatives ?? [])].some((text) => normalize(text).includes(search))),
  )
  const canReview = words.some(({ item }) => item && !item.needsReview)

  return (
    <main className="pt-safe px-4 pb-6">
      <div className="sticky top-0 z-10 bg-tg-bg pb-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Назад в профиль"
            onClick={back}
            className="-ml-2 flex size-11 items-center justify-center rounded-full active:bg-tg-secondary-bg"
          >
            <ArrowLeft size={22} />
          </button>
          <h1 className="flex-1 text-xl font-black">{known ? 'Изученные слова' : 'Слабые слова'}</h1>
          <span className="rounded-xl bg-tg-secondary-bg px-3 py-1 text-sm font-bold tabular-nums" aria-live="polite">
            {search ? `${visible.length} из ${words.length}` : words.length}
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
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1 bg-transparent py-3 outline-none"
            />
          </label>
        )}
      </div>
      {words.length === 0 ? (
        <div className="mt-8 text-center">
          <CheckCircle2 className="mx-auto mb-3 text-brand" size={40} aria-hidden />
          <p className="font-bold">{known ? 'Изученных слов пока нет' : 'Слабых слов пока нет'}</p>
          <p className="mt-2 text-sm">
            {known ? 'Выполните первое задание, чтобы добавить слова в список.' : 'Здесь появятся слова, в которых вы ошиблись.'}
          </p>
          <Link className="mt-4 inline-block p-2 font-bold text-tg-link" to="/">К урокам</Link>
        </div>
      ) : (
        <>
          {!search && (
            <div className="mb-4">
              <p className="text-sm leading-relaxed">
                {known
                  ? 'Все слова, которые встречались в упражнениях, в том числе слова с ошибками.'
                  : 'Здесь все слова, в которых вы ошибались. Сначала те, где ошибок больше.'}
              </p>
              {canReview && (
                <Link to="/review" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand/10 px-4 py-3 text-sm font-bold">
                  <RefreshCw size={16} className="text-brand" aria-hidden />
                  Перейти к повторению
                </Link>
              )}
            </div>
          )}
          {visible.length === 0 ? (
            <div className="mt-6 text-center">
              <p className="font-bold">Ничего не найдено</p>
              <button type="button" onClick={() => setQuery('')} className="p-3 font-bold text-tg-link">
                Сбросить поиск
              </button>
            </div>
          ) : (
            <ul aria-label={known ? 'Список изученных слов' : 'Список слабых слов'} className="divide-y divide-tg-secondary-bg rounded-2xl border-2 border-tg-secondary-bg">
              {visible.map(({ id, item, stat }) => (
                <li key={id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 break-words">
                    {item && !item.needsReview ? (
                      <>
                        <p lang="bxr" className="text-lg font-black">{item.bxr}</p>
                        <p className="text-sm opacity-80">{[item.ru, ...(item.ruAlternatives ?? [])].join(', ')}</p>
                      </>
                    ) : <p className="text-sm text-tg-hint">Слово недоступно в текущем курсе</p>}
                  </div>
                  <div className="shrink-0 text-right text-xs font-semibold tabular-nums">
                    {stat.errors > 0 ? (
                      <p className="rounded-lg bg-danger/10 px-2 py-1">Ошибок — {stat.errors}</p>
                    ) : (
                      <p className="rounded-lg bg-brand/10 px-2 py-1">Без ошибок</p>
                    )}
                    <p className="mt-1 pr-2 opacity-70">Ответов — {stat.seen}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  )
}

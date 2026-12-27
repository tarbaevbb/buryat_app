import { phraseAndCompletion } from '../data/exercises/distractors'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useBackButton } from '../telegram/hooks'
import { useToday } from '../hooks/useToday'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { TopBar } from '../components/TopBar'
import { Pronunciation } from '../components/Pronunciation'
import { AnswerHint } from '../features/lesson/AnswerHint'
import { OptionCard } from '../components/Button'
import { useProgress } from '../store/progressStore'
import { pickReviewWords, weakWords, knownWords } from '../lib/srs'
import { normalize } from '../lib/normalize'
import { reviewXp } from '../lib/progress'
import { feedback, primeFeedback } from '../lib/feedback'
import { course } from '../data/course'
import { makeRng, shuffle } from '../lib/rng'
import { CourseReport } from '../components/CourseReport'
import { useAwardReview } from '../hooks/useAwardLesson'
import type { VocabItem } from '../data/types'

/** Локальный предпросмотр XP (совпадает с формулой сервера). */
const reviewXpLocalPreview = reviewXp

/**
 * По умолчанию повторяем по расписанию. Из профиля можно начать досрочно.
 * Формат — «выбери перевод», 10 слов за подход.
 */
export function ReviewScreen() {
  const location = useLocation()
  return <ReviewRound key={location.search} />
}

function ReviewRound() {
  const wordStats = useProgress((s) => s.wordStats)
  const recordWord = useProgress((s) => s.recordWord)
  const awardReview = useAwardReview()
  const today = useToday()
  const [params] = useSearchParams()
  const list = params.get('list')
  const selected = list === 'selected' ? new Set((params.get('words') ?? '').split(',')) : null
  const manual = list === 'weak' || list === 'known' || selected !== null
  const navigate = useNavigate()
  const location = useLocation()
  const back = () => {
    if (location.state?.fromDictionary) navigate(-1)
    else navigate('/profile/known-words', { replace: true })
  }
  useBackButton(manual, back)
  const [practiced, setPracticed] = useState<Set<string>>(() => new Set())
  const candidates = manual
    ? (list === 'weak' ? weakWords(wordStats) : knownWords(wordStats))
        .filter(({ id }) => !selected || selected.has(id))
        .map(({ item }) => item)
        .filter((item): item is VocabItem => Boolean(item && !item.needsReview && !practiced.has(item.id)))
    : pickReviewWords(wordStats, 10, today)
  const [index, setIndex] = useState(0)
  const [wrongPicks, setWrongPicks] = useState<string[]>([])
  const [errors, setErrors] = useState(0)
  const [revealed, setRevealed] = useState(false)
  /** Сколько слов закрыто с первой попытки — для награды. */
  const [firstTry, setFirstTry] = useState(0)
  const firstTryRef = useRef(true)
  const awardedRef = useRef(false)
  const [attempt, setAttempt] = useState(() => crypto.randomUUID())
  const pending = useProgress((s) => s.pendingReviews.some((review) => review.id === attempt))
  const award = useProgress((s) => (s.lastAward?.id === attempt ? s.lastAward : null))

  /**
   * Список слов фиксируется на подход. Считаем его по «снимку» статистики
   * один раз при старте подхода: если бы список зависел от живого `wordStats`,
   * он пересобирался бы после каждого ответа и текущее слово «перескакивало».
   */
  const [batch, setBatch] = useState<VocabItem[] | null>(null)
  const words = batch ?? candidates.slice(0, 10)

  const current: VocabItem | undefined = words[index]

  const options = useMemo(() => {
    if (!current) return []
    const acceptedAnswers = [current.ru, ...(current.ruAlternatives ?? [])]
    const answerKeys = new Set(acceptedAnswers.map(normalize))
    const pool = [...course.vocab.values()].filter((v) => {
      if (v.needsReview || (wordStats[v.id]?.seen ?? 0) === 0 || phraseAndCompletion(current, v)) return false
      return ![v.ru, ...(v.ruAlternatives ?? [])].some((translation) =>
        answerKeys.has(normalize(translation)),
      )
    })
    const rng = makeRng(index + current.id.length)
    const wrongAnswers: string[] = []
    const seen = new Set(answerKeys)
    for (const candidate of shuffle(pool, rng)) {
      const translations = [candidate.ru, ...(candidate.ruAlternatives ?? [])]
      const keys = translations.map(normalize)
      if (keys.some((key) => !key || seen.has(key))) continue
      keys.forEach((key) => seen.add(key))
      wrongAnswers.push(candidate.ru)
      if (wrongAnswers.length >= 3) break
    }
    return shuffle([current.ru, ...wrongAnswers], rng)
  }, [current, index, wordStats])

  const pick = (option: string) => {
    if (!current || wrongPicks.includes(option)) return
    if (!batch) setBatch(words)
    primeFeedback()

    const acceptedAnswers = [current.ru, ...(current.ruAlternatives ?? [])]
    if (acceptedAnswers.some((answer) => normalize(option) === normalize(answer))) {
      feedback('correct')
      recordWord(current.id, true)
      setRevealed(false)
      if (firstTryRef.current) setFirstTry((n) => n + 1)
      firstTryRef.current = true
      setWrongPicks([])
      setIndex((i) => i + 1)
      return
    }

    feedback('wrong')
    setErrors((n) => n + 1)
    recordWord(current.id, false)
    firstTryRef.current = false
    setWrongPicks((p) => [...p, option])
  }

  const finished = words.length > 0 && index >= words.length
  const noWords = words.length === 0

  /** Награда за подход: считается один раз при завершении. */
  useEffect(() => {
    if (!finished || words.length === 0 || awardedRef.current) return
    awardedRef.current = true
    void awardReview({
      id: attempt,
      correct: firstTry,
      total: words.length,
    })
  }, [finished, words.length, firstTry, awardReview, attempt])

  const restart = () => {
    // Новый подход — фиксируем свежую статистику и новый набор слов.
    if (manual) setPracticed(new Set([...practiced, ...words.map((w) => w.id)]))
    setBatch(null)
    setAttempt(crypto.randomUUID())
    awardedRef.current = false
    firstTryRef.current = true
    setIndex(0)
    setWrongPicks([])
    setErrors(0)
    setFirstTry(0)
  }

  return (
    <div className="flex min-h-full flex-col">
      <TopBar />

      <main className="flex-1 px-4 pb-8">
        <div className="mb-5 flex items-center gap-2">
          {manual ? (
            <button
              onClick={back}
              type="button"
              aria-label="Назад к словам"
              className="flex size-11 items-center justify-center rounded-full active:bg-tg-secondary-bg"
            >
              <ArrowLeft size={22} />
            </button>
          ) : (
            <RefreshCw size={20} className="text-brand" />
          )}
          <h1 className="text-lg font-black">Повторение</h1>
        </div>

        {noWords && (
          <p className="rounded-2xl bg-tg-secondary-bg p-4 text-sm text-tg-hint">
            {selected
              ? 'Нет доступных слов в этой подборке.'
              : Object.keys(wordStats).length
                ? 'На сегодня всё. Новые слова появятся по расписанию.'
                : 'Пройдите первый урок, чтобы появились слова для повторения.'}
          </p>
        )}

        {!noWords && finished && (
          <div className="rounded-2xl border-2 border-brand/30 bg-brand/10 p-5 text-center">
            <p className="text-4xl">🎯</p>
            <p className="mt-2 font-black">Повторение завершено</p>
            <p className="text-sm text-brand">
              С первой попытки: {firstTry} из {words.length}
            </p>
            <p className="mt-1 text-sm font-bold text-gold">
              {pending ? 'Оценка · ' : ''}+{award?.xp ?? reviewXpLocalPreview(firstTry, words.length)} XP
            </p>
            {candidates.some((item) => !words.includes(item)) ? (
              <button
                type="button"
                onClick={restart}
                style={{ ['--btn-shadow' as string]: 'var(--color-brand-shadow)' }}
                className="btn-3d no-select mt-4 w-full bg-brand py-3 text-white"
              >
                Ещё подход
              </button>
            ) : manual ? (
              <button type="button" onClick={back} className="mt-3 p-2 text-sm font-bold text-tg-link">
                К списку слов
              </button>
            ) : (
              <p className="mt-3 text-sm">На сегодня всё!</p>
            )}
          </div>
        )}

        {!noWords && !finished && current && (
          <>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-tg-hint">
              {index + 1} из {words.length}
            </p>
            <div className="mb-5 rounded-2xl bg-tg-secondary-bg p-5 text-center">
              <div className="flex flex-wrap items-center justify-center gap-3">
                <p lang="bxr" className="min-w-0 break-words text-2xl font-black">
                  {current.bxr}
                </p>
                <Pronunciation kind="word" id={current.id} text={current.bxr} />
              </div>
            </div>
            <div className="grid gap-3">
              {options.length === 1 ? (
                revealed ? (
                  <>
                    <p className="text-center font-bold">{current.ru}</p>
                    <button className="rounded-xl bg-brand/10 p-3" onClick={() => pick(current.ru)}>
                      Вспомнил
                    </button>
                    <button
                      className="rounded-xl bg-danger/10 p-3"
                      onClick={() => {
                        recordWord(current.id, false)
                        firstTryRef.current = false
                        setErrors((n) => n + 1)
                        pick(current.ru)
                      }}
                    >
                      Не вспомнил
                    </button>
                  </>
                ) : (
                  <button
                    className="rounded-xl bg-brand/10 p-3"
                    onClick={() => {
                      setBatch(words)
                      setRevealed(true)
                    }}
                  >
                    Показать перевод
                  </button>
                )
              ) : (
                options.map((option) => {
                  const isWrong = wrongPicks.includes(option)
                  return (
                    <OptionCard
                      key={option}
                      state={isWrong ? 'wrong' : 'idle'}
                      disabled={isWrong}
                      onClick={() => pick(option)}
                    >
                      {option}
                    </OptionCard>
                  )
                })
              )}
            </div>
            <CourseReport
              key={current.id}
              task={'Повторение · ' + current.id + ' · ' + current.bxr + ' — ' + current.ru}
              lesson={course.lessons.find((l) => l.newVocabIds.includes(current.id))?.id ?? ''}
            />
            {wrongPicks.length > 0 && <AnswerHint word={current} picked={wrongPicks.at(-1)} />}
            <p className="mt-4 text-center text-xs text-tg-hint">Ошибок за подход: {errors}</p>
          </>
        )}
      </main>
    </div>
  )
}

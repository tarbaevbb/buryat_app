import { isWeak } from '../../lib/wordSchedule'
import {
  clearCheckpoint,
  readCheckpoint,
  saveCheckpoint,
  type Checkpoint,
  type AnswerDraft,
} from './checkpoint'
import { hashString } from '../../lib/rng'
import { useLessonAnalytics } from '../../hooks/useLessonAnalytics'
import { CourseReport } from '../../components/CourseReport'
import { rememberMistake, type Mistakes } from './mistakes'
import { MistakeDrill } from './MistakeDrill'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { generateExercises, exerciseVocabIds } from '../../data/exercises'
import { WordCard } from './WordCard'
import { introductions } from './introductions'
import { course, getLesson } from '../../data/course'
import { HEART_REFILL_MS, useProgress } from '../../store/progressStore'
import { sessionSummary, useSession } from '../../store/sessionStore'
import { feedback, primeFeedback } from '../../lib/feedback'
import { isTelegram, lockSwipes, unlockSwipes } from '../../telegram/init'
import { useBackButton, useMainButton } from '../../telegram/hooks'
import { Hearts } from '../../components/Hearts'
import { syncLessons, useAwardLesson } from '../../hooks/useAwardLesson'
import { SelectExerciseView } from './exercises/SelectExercise'
import { BuildExerciseView } from './exercises/BuildExercise'
import { MatchExerciseView } from './exercises/MatchExercise'
import { LessonResultSheet } from './LessonResultSheet'

interface Props {
  lessonId: string
  onExit: () => void
  onCompletedExit?: () => void
}

/**
 * Экран урока: прогресс сверху, задание по центру, «Проверить/Продолжить» снизу.
 * Сердца уменьшаются за каждую ошибку; при нуле урок прерывается.
 *
 * Внутри Telegram кнопка снизу — нативная MainButton, поэтому своя кнопка
 * не показывается (иначе их было бы две). В браузере — обычная кнопка.
 */
export function LessonScreen({ lessonId, onExit, onCompletedExit }: Props) {
  const revision = useProgress((s) => s.progressRevision)
  const [initial] = useState(() => readCheckpoint(lessonId, useProgress.getState()))
  const saved = initial?.revision === revision ? initial : undefined
  const [choice, choose] = useState<'resume' | 'fresh'>()
  if (saved && !choice)
    return <ResumeChoice saved={saved} lessonId={lessonId} onExit={onExit} choose={choose} />
  return (
    <ActiveLesson
      key={revision ?? 'initial'}
      lessonId={lessonId}
      onExit={onExit}
      onCompletedExit={onCompletedExit}
      saved={choice === 'resume' ? saved : undefined}
    />
  )
}

function ResumeChoice({
  lessonId,
  onExit,
  saved,
  choose,
}: Props & { saved: Checkpoint; choose: (mode: 'resume' | 'fresh') => void }) {
  useBackButton(true, onExit)
  const { index, phase } = saved.position
  const completed = index + Number(phase === 'checked')
  const lesson = getLesson(lessonId)
  return (
    <main className="pt-safe mx-auto max-w-md px-5 pb-10">
      <h1 className="mt-10 text-2xl font-black">Продолжить урок?</h1>
      <div className="my-6 rounded-2xl border-2 border-tg-secondary-bg p-4">
        <p className="text-sm text-tg-hint" lang="bxr">
          {lesson?.titleBxr}
        </p>
        <p className="text-lg font-bold">{lesson?.title}</p>
        <div className="my-3 h-3 overflow-hidden rounded-full bg-tg-secondary-bg">
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: (completed / saved.total) * 100 + '%' }}
          />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm font-semibold">
          <span>
            Выполнено {completed} из {saved.total}
          </span>
          <span className="text-tg-hint">Ошибок · {saved.position.mistakes}</span>
        </div>
      </div>
      <button
        className="w-full rounded-2xl bg-brand p-4 font-bold text-white"
        onClick={() => choose('resume')}
      >
        Продолжить
      </button>
      <button
        className="mt-3 w-full rounded-2xl bg-tg-secondary-bg p-4 font-bold"
        onClick={() => {
          clearCheckpoint(lessonId)
          choose('fresh')
        }}
      >
        Начать заново
      </button>
      <p className="mt-2 text-sm text-tg-hint">
        При новом старте статистика ответов сохранится. Потраченные сердца не вернутся.
      </p>
      <button className="mt-4 w-full p-3 font-bold text-sky" onClick={onExit}>
        К урокам
      </button>
    </main>
  )
}

const emptyDraft = { answer: {}, cardIndex: 0 }

function ActiveLesson({ lessonId, onExit, onCompletedExit = onExit, saved }: Props & { saved?: Checkpoint }) {
  const lesson = getLesson(lessonId)
  const [options] = useState(() => {
    const state = useProgress.getState()
    return (
      saved?.options ?? {
        wordStats: Object.fromEntries(Object.entries(state.wordStats).filter(([, stat]) => isWeak(stat))),
        attempt: state.lessonAttempts[lessonId] ?? 0,
      }
    )
  })
  const exercises = useMemo(() => generateExercises(lessonId, 10, options), [lessonId, options])
  const signature = useMemo(() => hashString(JSON.stringify(exercises)), [exercises])
  const missed = useRef<Checkpoint['missed']>(saved?.missed.slice() ?? [])
  const [saveFailed, setSaveFailed] = useState(false)
  const cards = useMemo(() => (lesson ? introductions(course, lesson, exercises) : []), [lesson, exercises])
  const session = useSession()
  // Telegram может переключить индекс в Zustand раньше, чем React применит сброс поля.
  const [draft, setDraft] = useState({
    index: saved?.position.index ?? 0,
    answer: saved?.answer ?? {},
    cardIndex: saved?.cardIndex ?? 0,
  })
  const { answer, cardIndex } = draft.index === session.index ? draft : emptyDraft
  const setAnswer = (answer: AnswerDraft) => setDraft({ index: session.index, answer, cardIndex })
  const finished = session.phase === 'done'
  const isLast = session.index >= session.exercises.length - 1
  const solved = finished || (isLast && session.phase === 'checked')
  useLessonAnalytics(session)
  const card = cards[session.index]?.[cardIndex]
  const { start, submitCorrect, submitWrong, next, clear } = session
  const loseHeart = useProgress((s) => s.loseHeart)
  const hearts = useProgress((s) => s.hearts)
  const heartsNow = useProgress((s) => s.heartsNow)
  const recordWord = useProgress((s) => s.recordWord)
  const recordAttempt = useProgress((s) => s.recordAttempt)
  const awardLesson = useAwardLesson()

  const [outOfHearts, setOutOfHearts] = useState(hearts <= 0)
  const [confirmedExit, setConfirmedExit] = useState(false)
  const mistakes = useRef<Mistakes>(new Map())
  const [reviewed, setReviewed] = useState(false)
  const awardedRef = useRef(false)
  const previousScore = useMemo(() => useProgress.getState().lessons[lessonId]?.score ?? 0, [lessonId])
  const lastAward = useProgress((s) => s.lastAward)
  const inTelegram = isTelegram()

  useEffect(() => {
    mistakes.current.clear()
    if (saved) {
      const { attemptId, index, phase, results, hadError, mistakes: count, firstTry } = saved.position
      useSession.setState({
        lessonId,
        exercises,
        attemptId,
        index,
        phase,
        results,
        hadError,
        mistakes: count,
        firstTry,
      })
      for (const error of saved.missed)
        rememberMistake(mistakes.current, exercises[error.index], course, error.pairId)
    } else start(lessonId, exercises)
    setReviewed(false)
    awardedRef.current = false
    return () => clear()
  }, [lessonId, exercises, start, clear, saved])

  useLayoutEffect(() => {
    if (session.lessonId !== lessonId || session.exercises !== exercises || solved) return
    const { attemptId, index, phase, results, hadError, mistakes, firstTry } = session
    if (!index && !results.length && !cardIndex && !mistakes && !Object.keys(answer).length) return
    const success = saveCheckpoint({
      position: { lessonId, attemptId, index, phase, results, hadError, mistakes, firstTry },
      signature,
      total: exercises.length,
      options,
      cardIndex,
      answer,
      missed: missed.current,
      revision: useProgress.getState().progressRevision,
    })
    setSaveFailed(!success)
  }, [session, lessonId, exercises, signature, options, cardIndex, answer, solved])

  // Пока идёт урок, запрещаем вертикальные свайпы и просим подтверждение
  // при закрытии: случайный свайп не должен сбрасывать прогресс.
  // На остальных экранах приложение остаётся «листаемым» — там это мешает.
  useEffect(() => {
    lockSwipes()
    return () => unlockSwipes()
  }, [])

  const current = session.exercises[session.index]
  const progress = session.exercises.length
    ? Math.round(((session.index + (session.phase === 'checked' ? 1 : 0)) / session.exercises.length) * 100)
    : 0

  const handleWrong = useCallback(
    (pairId?: string) => {
      if (!current || useSession.getState().phase !== 'answering') return
      missed.current.push({ index: useSession.getState().index, pairId })
      submitWrong()
      loseHeart()
      if (heartsNow() <= 0) {
        feedback('heartLost')
        setOutOfHearts(true)
      }
      const wordId = rememberMistake(mistakes.current, current, course, pairId)
      if (wordId) recordWord(wordId, false)
    },
    [submitWrong, loseHeart, heartsNow, current, recordWord],
  )

  const handleCorrect = useCallback(() => {
    if (!current || useSession.getState().phase !== 'answering') return
    const ids = new Set(exerciseVocabIds(current))
    if (current.kind === 'match' || ids.size === 1 || !useSession.getState().hadError)
      ids.forEach((id) => recordWord(id, true))
    // Точность считаем по заданию: одна попытка на задание,
    // в минус идёт, если в этом задании была ошибка.
    recordAttempt(useSession.getState().hadError)
    submitCorrect([...ids])
  }, [submitCorrect, current, recordWord, recordAttempt])

  const summary = useMemo(() => sessionSummary(session, previousScore), [session, previousScore])

  const finish = useCallback(() => {
    if (!lesson || awardedRef.current) return
    awardedRef.current = true
    awardLesson({ lessonId, summary, attemptId: session.attemptId })
    clearCheckpoint(lessonId)
  }, [lesson, lessonId, summary, awardLesson, session.attemptId])

  // После последнего ответа можно закрыть Mini App до нажатия «Завершить».
  useLayoutEffect(() => {
    if (solved && session.lessonId === lessonId && session.exercises.length) finish()
  }, [solved, session.lessonId, lessonId, session.exercises.length, finish])

  useEffect(() => {
    if (finished && session.exercises.length) feedback('complete')
  }, [finished, session.exercises.length])

  const mainAction = useCallback(() => {
    primeFeedback()
    feedback('tap')
    if (finished) {
      onCompletedExit()
      return
    }
    if (card) {
      setDraft({ index: session.index, cardIndex: cardIndex + 1, answer: {} })
      return
    }
    next()
  }, [finished, next, onCompletedExit, card, session.index, cardIndex])

  useMainButton({
    text: card ? 'Запомнил' : isLast ? 'Завершить' : 'Продолжить',
    visible:
      !confirmedExit &&
      !(outOfHearts && hearts <= 0) &&
      !finished &&
      (Boolean(card) || session.phase === 'checked'),
    enabled: true,
    onClick: mainAction,
  })

  const backAction = useCallback(() => {
    if (solved) return onCompletedExit()
    if (outOfHearts && hearts <= 0) {
      onExit()
      return
    }
    primeFeedback()
    feedback('tap')
    setConfirmedExit(true)
  }, [solved, outOfHearts, hearts, onExit, onCompletedExit])
  useBackButton(true, backAction)

  if (!lesson) {
    return (
      <div className="p-6 text-center">
        <p className="font-bold">Урок не найден.</p>
        <button type="button" onClick={onExit} className="mt-4 font-bold text-sky">
          Вернуться
        </button>
      </div>
    )
  }

  // Гемов нет, поэтому «выкупить» сердца нельзя: ждём, пока одно
  // восстановится само. `Hearts` тикает раз в секунду и обновляет стор,
  // поэтому экран сам вернётся к уроку.
  if (outOfHearts && hearts <= 0) {
    const refillMinutes = Math.round(HEART_REFILL_MS / 60000)
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-6 text-center">
        <span className="text-5xl">💔</span>
        <h2 className="text-xl font-black">Сердца закончились</h2>
        <p className="text-sm text-tg-hint">
          Сердца восстанавливаются сами — по одному каждые {refillMinutes} минут. Можно вернуться позже и
          продолжить урок.
        </p>
        <div className="w-full">
          <Hearts />
        </div>
        <button
          type="button"
          onClick={onExit}
          style={{ ['--btn-shadow' as string]: 'rgba(0,0,0,0.15)' }}
          className="btn-3d no-select w-full bg-tg-secondary-bg py-3 text-tg-text"
        >
          Выйти
        </button>
      </div>
    )
  }

  if (finished) {
    if (mistakes.current.size && !reviewed)
      return <MistakeDrill mistakes={mistakes.current} finish={() => setReviewed(true)} />
    const confirmed = lastAward?.id === session.attemptId
    return (
      <LessonResultSheet
        summary={confirmed ? { ...summary, xp: lastAward.xp } : summary}
        pending={syncLessons && !confirmed}
        lesson={lesson}
        onContinue={onCompletedExit}
      />
    )
  }

  if (!current) {
    return (
      <div className="p-6 text-center">
        <p className="font-bold">В этом уроке нет заданий.</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-full flex-col">
      <header className="pt-safe sticky top-0 z-10 bg-tg-bg/95 backdrop-blur">
        <div className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            aria-label="Выйти из урока"
            onClick={backAction}
            className="no-select text-tg-hint"
          >
            <X size={22} />
          </button>
          <div className="h-3 flex-1 overflow-hidden rounded-full bg-tg-secondary-bg">
            <motion.div
              className="h-full rounded-full bg-brand"
              animate={{ width: `${progress}%` }}
              transition={{ type: 'spring', stiffness: 120, damping: 18 }}
            />
          </div>
          <Hearts compact />
        </div>
      </header>

      <main className="flex-1 px-4 pb-6 pt-2">
        {lesson.goal && session.index === 0 && (
          <p className="mb-4 text-sm font-semibold text-tg-hint">Цель урока — {lesson.goal.toLowerCase()}.</p>
        )}
        {card ? (
          <WordCard key={card.id} word={card} />
        ) : (
          <>
            {current.kind === 'select' && (
              <SelectExerciseView
                key={session.index}
                draft={answer}
                onDraft={setAnswer}
                exercise={current}
                checked={session.phase === 'checked'}
                onWrong={handleWrong}
                onCorrect={handleCorrect}
              />
            )}
            {current.kind === 'build' && (
              <BuildExerciseView
                key={session.index}
                draft={answer}
                onDraft={setAnswer}
                exercise={current}
                checked={session.phase === 'checked'}
                onWrong={handleWrong}
                onCorrect={handleCorrect}
              />
            )}
            {current.kind === 'match' && (
              <MatchExerciseView
                key={session.index}
                draft={answer}
                onDraft={setAnswer}
                exercise={current}
                checked={session.phase === 'checked'}
                onWrong={handleWrong}
                onCorrect={handleCorrect}
              />
            )}
          </>
        )}
        <CourseReport
          key={session.index + '-' + (card?.id ?? 'task')}
          lesson={lessonId}
          task={
            card
              ? 'Карточка · ' + card.id + ' · ' + card.bxr + ' — ' + card.ru
              : current.id +
                ' · ' +
                (current.kind === 'match'
                  ? current.pairs.map((p) => p.bxr + ' — ' + p.ru).join(', ')
                  : current.prompt +
                    ' → ' +
                    current.answer +
                    ' · ' +
                    (current.kind === 'select' ? current.options : current.tokens).join(', '))
          }
        />
      </main>

      <footer className="pb-safe sticky bottom-0 border-t-2 border-tg-secondary-bg bg-tg-bg px-4 py-3">
        {card || session.phase === 'checked' ? (
          // В Telegram эту роль выполняет MainButton — свою кнопку не дублируем.
          !inTelegram && (
            <button
              type="button"
              onClick={mainAction}
              style={{ ['--btn-shadow' as string]: 'var(--color-brand-shadow)' }}
              className="btn-3d no-select w-full bg-brand py-3.5 text-base text-white"
            >
              {card ? 'Запомнил' : isLast ? 'Завершить' : 'Продолжить'}
            </button>
          )
        ) : (
          <p className="text-center text-sm text-tg-hint">
            Выберите ответ
            {session.mistakes > 0 && ` · ошибок: ${session.mistakes}`}
          </p>
        )}
      </footer>

      {confirmedExit && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 p-6">
          <div className="w-full max-w-sm rounded-2xl bg-tg-bg p-5 text-center">
            <h3 className="mb-2 text-lg font-black">Выйти из урока?</h3>
            <p className="mb-5 text-sm text-tg-hint">
              {saveFailed
                ? 'Не удалось сохранить место в уроке на этом устройстве.'
                : 'Продолжить можно будет на этом устройстве.'}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmedExit(false)}
                style={{ ['--btn-shadow' as string]: 'rgba(0,0,0,0.15)' }}
                className="btn-3d no-select flex-1 bg-tg-secondary-bg py-3 text-tg-text"
              >
                Продолжить
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmedExit(false)
                  onExit()
                }}
                style={{ ['--btn-shadow' as string]: 'var(--color-danger-shadow)' }}
                className="btn-3d no-select flex-1 bg-danger py-3 text-white"
              >
                Выйти
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

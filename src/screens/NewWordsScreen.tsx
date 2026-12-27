import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { course } from '../data/course'
import { CourseReport } from '../components/CourseReport'
import { addWords, missingWords, completedWords } from '../data/courseUpdates'
import { buildReverseSelect, buildSelect } from '../data/exercises/select'
import { useProgress } from '../store/progressStore'
import { WordCard } from '../features/lesson/WordCard'
import { SelectExerciseView } from '../features/lesson/exercises/SelectExercise'
import { Button } from '../components/Button'
import { flushProgress } from '../hooks/useCloudAuth'
import { useBackButton } from '../telegram/hooks'

export function NewWordsScreen() {
  const navigate = useNavigate()
  const back = useCallback(() => navigate('/', { replace: true }), [navigate])
  useBackButton(true, back)
  const results = useProgress((s) => s.lessons)
  const [tasks] = useState(() => {
    const missing = missingWords(course, results).slice(0, 5)
    const known = new Set([
      ...Object.values(results).flatMap(completedWords),
      ...missing.map((m) => m.word.id),
    ])
    const fresh = missing.map((entry) => entry.word)
    const available = [...course.vocab.values()].filter((w) => !w.needsReview)
    const pool = available.filter((w) => known.has(w.id))
    return [buildSelect, buildReverseSelect].flatMap((build) =>
      missing.map(({ lesson, word }) => ({
        lesson,
        word,
        exercise:
          build(Math.random, word, fresh) ??
          build(Math.random, word, pool) ??
          build(Math.random, word, available),
      })),
    )
  })
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'card' | 'question' | 'checked'>('card')
  const current = tasks[index]
  const remaining = missingWords(course, results).length

  function answer(ok: boolean) {
    const { lesson, word, exercise } = current
    const state = useProgress.getState()
    const result = state.lessons[lesson.id]
    if (!result) return back()
    state.recordWord(word.id, ok)
    if (!ok) return
    if (exercise?.promptLang === 'ru') {
      useProgress.setState({
        lessons: {
          ...state.lessons,
          [lesson.id]: {
            ...result,
            material: addWords(lesson, result, [word.id]),
          },
        },
      })
      void flushProgress()
    }
    setPhase('checked')
  }

  return (
    <main className="pt-safe pb-safe mx-auto grid max-w-lg gap-5 px-4">
      <header className="mt-3 flex items-center gap-3">
        <button className="grid size-11 place-items-center" onClick={back} aria-label="Назад">
          <ArrowLeft />
        </button>
        <h1 className="text-lg font-black">Новые слова</h1>
      </header>
      {!current ? (
        <>
          <h2 className="text-xl font-black">
            {tasks.length ? 'Тренировка завершена' : 'Вы изучили все обновления'}
          </h2>
          {remaining > 0 && (
            <Button onClick={() => navigate('/new-words', { replace: true })}>
              Продолжить · осталось {remaining}
            </Button>
          )}
          <Button onClick={back} variant="plain">
            К урокам
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm font-bold text-tg-hint">
            {current.lesson.title} · {index + 1} из {tasks.length}
          </p>
          {phase === 'card' ? (
            <>
              <WordCard word={current.word} />
              <Button onClick={() => setPhase('question')}>Запомнил</Button>
            </>
          ) : current.exercise ? (
            <>
              <SelectExerciseView
                key={index}
                exercise={current.exercise}
                checked={phase === 'checked'}
                onCorrect={() => answer(true)}
                onWrong={() => answer(false)}
              />
              {phase === 'checked' && (
                <Button
                  onClick={() => {
                    setIndex(index + 1)
                    setPhase(tasks[index + 1]?.exercise?.promptLang === 'bxr' ? 'card' : 'question')
                  }}
                >
                  {index + 1 === tasks.length ? 'Завершить' : 'Дальше'}
                </Button>
              )}
            </>
          ) : (
            <p>Не хватает вариантов для проверки. Вернитесь к карте уроков.</p>
          )}
          <CourseReport
            key={index}
            lesson={current.lesson.id}
            task={'Обновление · ' + current.word.id + ' · ' + current.word.bxr + ' — ' + current.word.ru}
          />
        </>
      )}
    </main>
  )
}

import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Button } from '../components/Button'
import { course } from '../data/course'
import { completeUpdate, updatedLessons } from '../data/updatedExercises'
import { introductions } from '../features/lesson/introductions'
import { WordCard } from '../features/lesson/WordCard'
import { BuildExerciseView } from '../features/lesson/exercises/BuildExercise'
import { MatchExerciseView } from '../features/lesson/exercises/MatchExercise'
import { SelectExerciseView } from '../features/lesson/exercises/SelectExercise'
import { flushProgress } from '../hooks/useCloudAuth'
import { useProgress } from '../store/progressStore'
import { useBackButton } from '../telegram/hooks'

export function UpdatedExercisesScreen() {
  const navigate = useNavigate()
  const back = useCallback(() => navigate('/', { replace: true }), [navigate])
  useBackButton(true, back)
  // Список фиксируем на время занятия. Сохранение одного блока не сдвигает следующий.
  const [steps] = useState(() =>
    updatedLessons(course, useProgress.getState().lessons).flatMap((update) => {
      const lesson = { ...update.lesson, newVocabIds: update.newWords }
      const cards = introductions(course, lesson, update.tasks)
      return update.tasks.map((task, i) => ({
        update,
        task,
        cards: cards[i],
        last: i === update.tasks.length - 1,
      }))
    }),
  )
  const [index, setIndex] = useState(0)
  const [position, setPosition] = useState(0)
  const [checked, setChecked] = useState(false)
  const step = steps[index]
  if (!step)
    return (
      <main className="pt-safe mx-auto max-w-md px-5">
        <h1 className="mt-10 text-2xl font-black">Все обновления пройдены</h1>
        <p className="my-5">Результаты уроков и заработанные XP сохранены.</p>
        <Button className="w-full" onClick={back}>
          К урокам
        </Button>
      </main>
    )

  const { task, update, cards, last } = step
  const card = cards[position]
  function onCorrect() {
    setChecked(true)
    const state = useProgress.getState()
    if (!state.lessons[update.lesson.id]) return
    for (const word of cards) state.recordWord(word.id, true)
    if (!last) return
    const { lessons } = useProgress.getState()
    const id = update.lesson.id
    useProgress.setState({ lessons: { ...lessons, [id]: completeUpdate(update, lessons[id]) } })
    void flushProgress()
  }
  const props = {
    checked,
    onCorrect,
    onWrong: () => {
      const state = useProgress.getState()
      if (state.lessons[update.lesson.id]) {
        for (const word of cards) state.recordWord(word.id, false)
      }
    },
  }
  return (
    <main className="pt-safe pb-safe mx-auto max-w-lg px-4">
      <header className="my-4 flex items-center gap-3">
        <button type="button" aria-label="К урокам" className="p-2" onClick={back}>
          <ArrowLeft />
        </button>
        <div>
          <p className="text-sm text-tg-hint">
            Обновлённые задания · {index + 1} из {steps.length}
          </p>
          <h1 className="font-black">{update.lesson.title}</h1>
        </div>
      </header>
      <div key={index}>
        {card ? (
          <WordCard word={card} />
        ) : task.kind === 'select' ? (
          <SelectExerciseView {...props} exercise={task} />
        ) : task.kind === 'build' ? (
          <BuildExerciseView {...props} exercise={task} />
        ) : (
          <MatchExerciseView {...props} exercise={task} />
        )}
      </div>
      {card && (
        <Button className="mt-5 w-full" onClick={() => setPosition(position + 1)}>
          Запомнил
        </Button>
      )}
      {checked && (
        <Button
          className="mt-5 w-full"
          onClick={() => {
            setChecked(false)
            setPosition(0)
            setIndex(index + 1)
          }}
        >
          {index + 1 === steps.length ? 'Завершить' : 'Дальше'}
        </Button>
      )}
      <p className="my-4 text-center text-sm text-tg-hint">
        {checked && last ? 'Обновления этого урока пройдены.' : 'Прогресс сохраняется после каждого урока.'}
      </p>
    </main>
  )
}

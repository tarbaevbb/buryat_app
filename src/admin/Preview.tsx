import { Material } from '../features/lesson/material'
import { rememberMistake, type Mistakes } from '../features/lesson/mistakes'
import { MistakeDrill } from '../features/lesson/MistakeDrill'
import { useState } from 'react'
import { WordCard } from '../features/lesson/WordCard'
import { introductions } from '../features/lesson/introductions'
import type { Course, Lesson, Exercise } from '../data/types'
import { SelectExerciseView } from '../features/lesson/exercises/SelectExercise'
import { MatchExerciseView } from '../features/lesson/exercises/MatchExercise'
import { BuildExerciseView } from '../features/lesson/exercises/BuildExercise'

export function Preview({
  tasks,
  close,
  course,
  lesson,
}: {
  course: Course
  lesson: Lesson
  tasks: Exercise[]
  close: () => void
}) {
  const [index, next] = useState(0)
  const [checked, check] = useState(false)
  const [errors, setErrors] = useState(0)
  const task = tasks[index]
  const [position, move] = useState(0)
  const card = introductions(course, lesson, tasks)[index]?.[position]
  const [mistakes] = useState<Mistakes>(() => new Map())
  const [reviewed, setReviewed] = useState(false)
  const props = {
    checked,
    onCorrect: () => check(true),
    onWrong: (pairId?: string) => {
      setErrors((n) => n + 1)
      rememberMistake(mistakes, task, course, pairId)
    },
  }
  return (
    <Material.Provider value={course}>
      <div className="phone">
        <div className="flex justify-between mb-5">
          <strong>
            Пробный урок · {Math.min(index + 1, tasks.length)} / {tasks.length}
          </strong>
          <button onClick={close}>Закрыть</button>
        </div>
        {card ? (
          <>
            <WordCard word={card} />
            <button
              className="mt-6 w-full bg-brand text-white rounded-xl p-3 font-bold"
              onClick={() => move(position + 1)}
            >
              Запомнил
            </button>
          </>
        ) : task ? (
          <div key={index}>
            {task.kind === 'select' ? (
              <SelectExerciseView {...props} exercise={task} />
            ) : task.kind === 'build' ? (
              <BuildExerciseView {...props} exercise={task} />
            ) : (
              <MatchExerciseView {...props} exercise={task} />
            )}
            {checked && (
              <button
                className="mt-6 w-full bg-brand text-white rounded-xl p-3 font-bold"
                onClick={() => {
                  move(0)
                  check(false)
                  next(index + 1)
                }}
              >
                Верно! Продолжить
              </button>
            )}
          </div>
        ) : mistakes.size && !reviewed ? (
          <MistakeDrill mistakes={mistakes} finish={() => setReviewed(true)} />
        ) : (
          <>
            <h2>Урок завершён</h2>
            <p>Ошибок — {errors}. Прогресс ученика не изменён.</p>
          </>
        )}
      </div>
    </Material.Provider>
  )
}

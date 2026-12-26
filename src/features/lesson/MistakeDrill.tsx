import { useState } from 'react'
import type { Mistakes } from './mistakes'
import { BuildExerciseView } from './exercises/BuildExercise'
import { SelectExerciseView } from './exercises/SelectExercise'

/** Не меняет уже заработанные XP, точность и сердца. */
export function MistakeDrill({ mistakes, finish }: { mistakes: Mistakes; finish: () => void }) {
  const [index, setIndex] = useState(0)
  const [checked, setChecked] = useState(false)
  const task = Array.from(mistakes.values())[index]
  const props = { checked, onWrong: () => {}, onCorrect: () => setChecked(true) }
  return (
    <main className="px-4 py-6" key={index}>
      <h2 className="text-xl font-black">
        Работа над ошибками · {index + 1} из {mistakes.size}
      </h2>
      <p className="mb-5 mt-1 text-sm text-tg-hint">Без потери сердец и изменения оценки.</p>
      {task.kind === 'select' ? (
        <SelectExerciseView {...props} exercise={task} />
      ) : (
        <BuildExerciseView {...props} exercise={task} />
      )}
      {checked && (
        <button
          type="button"
          className="mt-5 w-full rounded-xl bg-brand p-3 font-bold text-white"
          onClick={() => {
            if (index + 1 === mistakes.size) finish()
            else {
              setChecked(false)
              setIndex(index + 1)
            }
          }}
        >
          {index + 1 === mistakes.size ? 'К результатам' : 'Дальше'}
        </button>
      )}
    </main>
  )
}

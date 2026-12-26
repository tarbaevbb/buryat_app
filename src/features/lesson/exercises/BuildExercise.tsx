import { Pronunciation } from '../../../components/Pronunciation'
import type { AnswerProps } from '../checkpoint'
import { Material } from '../material'
import { AnswerHint } from '../AnswerHint'
import { useContext, useState } from 'react'
import { motion } from 'framer-motion'
import type { BuildExercise } from '../../../data/types'
import { normalize } from '../../../lib/normalize'
import { feedback, primeFeedback } from '../../../lib/feedback'

interface Props extends AnswerProps {
  exercise: BuildExercise
  checked: boolean
  onWrong: () => void
  onCorrect: () => void
}

interface Tile {
  /** Уникальный ключ плитки — слова могут повторяться. */
  uid: string
  word: string
}

/**
 * Сборка предложения из плиток. Порядок плиток задаётся данными (стабилен),
 * пользователь складывает ответ в «строку» сверху.
 */
export function BuildExerciseView({ exercise, checked, onWrong, onCorrect, draft, onDraft }: Props) {
  const material = useContext(Material)
  const tiles = exercise.tokens.map((word, i) => ({ uid: i + ':' + word, word }))
  const [pool, setPool] = useState<Tile[]>(() => tiles.filter((t) => !draft?.line?.includes(t.uid)))
  const [line, setLine] = useState<Tile[]>(
    () => draft?.line?.flatMap((uid) => tiles.filter((t) => t.uid === uid)) ?? [],
  )
  const [tried, setTried] = useState(draft?.tried)

  const takeTile = (tile: Tile) => {
    if (checked) return
    primeFeedback()
    feedback('tap')
    setPool((p) => p.filter((t) => t.uid !== tile.uid))
    setLine((l) => [...l, tile])
    onDraft?.({ line: [...line, tile].map((t) => t.uid), tried })
  }

  const returnTile = (tile: Tile) => {
    if (checked) return
    primeFeedback()
    feedback('tap')
    setLine((l) => l.filter((t) => t.uid !== tile.uid))
    setPool((p) => [...p, tile])
    onDraft?.({ line: line.filter((t) => t.uid !== tile.uid).map((t) => t.uid), tried })
  }

  const check = () => {
    const built = line.map((t) => t.word).join(' ')
    if (normalize(built) === normalize(exercise.answer)) {
      feedback('correct')
      onCorrect()
    } else {
      feedback('wrong')
      setTried(built)
      onDraft?.({ line: line.map((t) => t.uid), tried: built })
      onWrong()
    }
  }

  return (
    <div className="animate-pop-in">
      <h2 className="mb-4 text-xl font-black">Переведите на бурятский</h2>

      <div className="mb-5 rounded-2xl bg-tg-secondary-bg p-5">
        <p className="text-lg font-bold leading-snug">{exercise.prompt}</p>
      </div>

      {!checked && <AnswerHint word={material.sentences.get(exercise.sentenceId)} picked={tried} reverse />}
      {checked && <Pronunciation kind="sentence" id={exercise.sentenceId} text={exercise.answer} />}
      {/* Строка ответа */}
      <div className="mb-4 min-h-[64px] border-b-2 border-dashed border-tg-secondary-bg pb-3">
        <div className="flex flex-wrap gap-2">
          {line.map((tile) => (
            <motion.button
              key={tile.uid}
              layout
              type="button"
              onClick={() => returnTile(tile)}
              className="card-3d no-select bg-tg-bg px-3 py-2 font-semibold"
            >
              {tile.word}
            </motion.button>
          ))}
          {line.length === 0 && <span className="py-2 text-sm text-tg-hint">Нажимайте слова ниже…</span>}
        </div>
      </div>

      {/* Пул слов */}
      <div className="mb-6 flex flex-wrap gap-2">
        {pool.map((tile) => (
          <motion.button
            key={tile.uid}
            layout
            type="button"
            onClick={() => takeTile(tile)}
            className="card-3d no-select bg-tg-bg px-3 py-2 font-semibold"
          >
            {tile.word}
          </motion.button>
        ))}
      </div>

      {!checked && (
        <button
          type="button"
          onClick={check}
          disabled={line.length === 0}
          style={{ ['--btn-shadow' as string]: 'var(--color-brand-shadow)' }}
          className="btn-3d no-select w-full bg-brand py-3.5 text-base text-white"
        >
          Проверить
        </button>
      )}

      {checked && (
        <p className="rounded-xl bg-brand/10 p-3 text-sm font-semibold text-brand">{exercise.answer}</p>
      )}
    </div>
  )
}

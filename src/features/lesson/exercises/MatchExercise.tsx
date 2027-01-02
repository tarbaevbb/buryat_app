import type { AnswerProps } from '../checkpoint'
import { Material } from '../material'
import { AnswerHint } from '../AnswerHint'
import { Pronunciation } from '../../../components/Pronunciation'
import { useContext, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import type { MatchExercise } from '../../../data/types'
import { shuffle, makeRng, hashString } from '../../../lib/rng'
import { feedback, primeFeedback } from '../../../lib/feedback'

interface Props extends AnswerProps {
  exercise: MatchExercise
  checked: boolean
  onWrong: (wordId: string) => void
  onCorrect: () => void
}

type Side = 'bxr' | 'ru'

interface Slot {
  id: string
  text: string
  side: Side
  pairIndex: number
}

/**
 * Сопоставление пар: слева бурятские слова, справа русские переводы.
 * Все пары найдены → onCorrect(). Неверная пара подсвечивается и гаснет.
 */
export function MatchExerciseView({ exercise, checked, onWrong, onCorrect, draft, onDraft }: Props) {
  const material = useContext(Material)
  const seed = useMemo(() => hashString(exercise.id), [exercise.id])
  const left = useMemo<Slot[]>(
    () =>
      shuffle(
        exercise.pairs.map((p, i) => ({
          id: `l${i}`,
          text: p.bxr,
          side: 'bxr' as Side,
          pairIndex: i,
        })),
        makeRng(seed),
      ),
    [exercise.pairs, seed],
  )
  const right = useMemo<Slot[]>(
    () =>
      shuffle(
        exercise.pairs.map((p, i) => ({
          id: `r${i}`,
          text: p.ru,
          side: 'ru' as Side,
          pairIndex: i,
        })),
        makeRng(seed + 1),
      ),
    [exercise.pairs, seed],
  )

  const [selected, setSelected] = useState<Slot | null>(
    () => [...left, ...right].find((s) => s.id === draft?.selected) ?? null,
  )
  const [matched, setMatched] = useState<number[]>(draft?.matched ?? [])
  const [hint, setHint] = useState(draft?.tried)
  const [wrongPair, setWrongPair] = useState<string[]>([])
  /** Ключ кадра: меняется при каждой ошибке, чтобы анимация проигрывалась снова. */
  const [shakeKey, setShakeKey] = useState(0)

  const total = exercise.pairs.length
  const done = matched.length === total

  const tap = (slot: Slot) => {
    if (checked || matched.includes(slot.pairIndex)) return
    primeFeedback()

    // Первый выбор либо смена стороны — просто выделяем плитку.
    if (!selected || selected.side === slot.side) {
      // Повторный тап по выделенной плитке снимает выделение.
      if (selected?.id === slot.id) {
        onDraft?.({ matched })
        setSelected(null)
        return
      }
      feedback('tap')
      onDraft?.({ matched, selected: slot.id })
      setSelected(slot)
      return
    }

    if (selected.pairIndex === slot.pairIndex) {
      feedback('correct')
      const next = [...matched, slot.pairIndex]
      onDraft?.({ matched: next })
      setHint(undefined)
      setMatched(next)
      setSelected(null)
      setWrongPair([])
      if (next.length === total) onCorrect()
      return
    }

    feedback('wrong')
    setWrongPair([selected.id, slot.id])
    setShakeKey((k) => k + 1)
    setSelected(null)
    // Первую плитку ученик выбрал как вопрос, вторую — как ответ.
    const id = exercise.pairs[selected.pairIndex].vocabId
    onDraft?.({ matched, tried: id })
    setHint(id)
    onWrong(id)
  }

  const slotState = (slot: Slot): string => {
    if (matched.includes(slot.pairIndex)) return 'bg-brand/10 border-brand text-brand opacity-60'
    if (selected?.id === slot.id) return 'bg-sky/10 border-sky text-sky'
    if (wrongPair.includes(slot.id)) return 'bg-danger/10 border-danger text-danger animate-shake'
    return 'bg-tg-bg border-tg-secondary-bg'
  }

  return (
    <div className="animate-pop-in">
      <h2 className="mb-1 text-xl font-black">Соедините пары</h2>
      <p className="mb-5 text-sm text-tg-hint">
        Найдено {matched.length} из {total}
      </p>

      {hint && <AnswerHint word={material.vocab.get(hint)} picked="pair" />}
      <div className="grid grid-cols-2 gap-3">
        {left.flatMap((slot, i) => [slot, right[i]]).map((slot) => (
          <motion.button
            key={`${slot.id}:${wrongPair.includes(slot.id) ? shakeKey : 0}`}
            type="button"
            disabled={checked || matched.includes(slot.pairIndex)}
            onClick={() => tap(slot)}
            className={`card-3d no-select min-w-0 [overflow-wrap:anywhere] px-2 py-3 text-center text-sm font-bold ${slotState(slot)}`}
          >
            {slot.text}
          </motion.button>
        ))}
      </div>

      {selected?.side === 'bxr' && (
        <Pronunciation kind="word" id={exercise.pairs[selected.pairIndex].vocabId} text={selected.text} />
      )}

      {done && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-5 rounded-xl bg-brand/10 p-3 text-center text-sm font-bold text-brand"
        >
          Все пары найдены 🎉
          {exercise.pairs.some(({ vocabId }) => {
            const word = material.vocab.get(vocabId)
            return word?.explanation || word?.recording
          }) && (
            <details className="mt-2 text-left font-normal text-tg-text">
              <summary className="cursor-pointer font-bold">Ответы и пояснения</summary>
              {exercise.pairs.map((pair) => (
                <p className="mt-2" key={pair.vocabId}>
                  <strong>{pair.bxr} — {pair.ru}</strong>{' '}
                  <Pronunciation kind="word" id={pair.vocabId} text={pair.bxr} />{' '}
                  {material.vocab.get(pair.vocabId)?.explanation}
                </p>
              ))}
            </details>
          )}
        </motion.div>
      )}
    </div>
  )
}

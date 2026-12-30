import { GrammarLinks } from '../../grammar/GrammarLinks'
import { Pronunciation } from '../../../components/Pronunciation'
import type { AnswerProps } from '../checkpoint'
import { Material } from '../material'
import { AnswerHint } from '../AnswerHint'
import { useContext, useRef, useState } from 'react'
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

export function BuildExerciseView(props: Props) {
  const gap = props.exercise.gap
  return gap ? <WriteWord {...props} gap={gap} /> : <BuildTiles {...props} />
}

function WriteWord({
  exercise,
  gap,
  checked,
  onWrong,
  onCorrect,
  draft,
  onDraft,
}: Props & { gap: NonNullable<BuildExercise['gap']> }) {
  const sentence = useContext(Material).sentences.get(exercise.sentenceId)
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState(draft?.typed ?? '')
  const [tried, setTried] = useState(draft?.tried)
  const answer = normalize(typed)
  const words = [gap.word, ...(sentence?.gapAlternatives ?? [])]
  const matched = words.find((word) => normalize(word) === answer)
  const blocked = !answer || (answer === tried && !matched)

  function edit(value: string) {
    setTyped(value)
    onDraft?.({ typed: value, tried })
  }

  function insert(letter: string) {
    const field = input.current
    if (!field) return
    field.focus()
    field.setRangeText(
      letter,
      field.selectionStart ?? typed.length,
      field.selectionEnd ?? typed.length,
      'end',
    )
    edit(field.value)
  }

  function check() {
    if (checked || blocked) return
    primeFeedback()
    if (matched) {
      feedback('correct')
      onCorrect()
    } else {
      feedback('wrong')
      setTried(answer)
      onDraft?.({ typed, tried: answer })
      onWrong()
    }
  }

  return (
    <div className="animate-pop-in">
      <h2 className="mb-4 text-xl font-black">Впишите пропущенное слово</h2>
      <div className="mb-4 rounded-2xl bg-tg-secondary-bg p-4">
        <p lang="bxr" className="text-2xl font-black">
          {checked ? gap.prompt.replace('___', matched ?? gap.word) : gap.prompt}
        </p>
        <p className="mt-1">{exercise.prompt}</p>
      </div>
      {checked ? (
        <p role="status" className="rounded-xl bg-brand/10 p-3 font-semibold">
          Верно! {sentence?.explanation}
        </p>
      ) : (
        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            check()
          }}
        >
          <input
            ref={input}
            lang="bxr"
            aria-label="Пропущенное слово"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            maxLength={64}
            className="w-full rounded-xl border-2 border-tg-secondary-bg bg-tg-bg p-3 text-lg focus:border-brand"
            value={typed}
            onChange={(event) => edit(event.target.value)}
          />
          <div className="grid grid-cols-3 gap-2">
            {['ү', 'ө', 'һ'].map((letter) => (
              <button
                key={letter}
                type="button"
                disabled={typed.length >= 64}
                className="rounded-xl bg-tg-secondary-bg p-3 text-lg font-black"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => insert(letter)}
              >
                {letter}
              </button>
            ))}
          </div>
          <button
            type="submit"
            disabled={blocked}
            className="btn-3d w-full bg-brand py-3.5 text-white"
          >
            Проверить
          </button>
          {tried && (
            <div role="status" className="rounded-xl bg-sky/10 p-3">
              <p>
                Впишите «{words.join('» или «')}». {exercise.answer}
              </p>
              <p className="mt-1 text-sm">{sentence?.explanation}</p>
            </div>
          )}
        </form>
      )}
      <GrammarLinks sentenceId={exercise.sentenceId} />
    </div>
  )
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
function BuildTiles({ exercise, checked, onWrong, onCorrect, draft, onDraft }: Props) {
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
        <p className="rounded-xl bg-brand/10 p-3 text-sm font-semibold text-brand">
          {exercise.answer} {material.sentences.get(exercise.sentenceId)?.explanation}
        </p>
      )}
      <GrammarLinks sentenceId={exercise.sentenceId} />
    </div>
  )
}

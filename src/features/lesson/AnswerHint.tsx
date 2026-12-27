import { useContext } from 'react'
import type { SentenceItem, VocabItem } from '../../data/types'
import { normalize } from '../../lib/normalize'
import { examplesFor } from '../../lib/dictionary'
import { Material } from './material'

export function AnswerHint({
  word,
  picked,
  reverse = false,
  explanation = word?.explanation,
}: {
  word?: VocabItem | SentenceItem
  picked?: string
  reverse?: boolean
  explanation?: string
}) {
  const course = useContext(Material)
  if (!word || word.needsReview || !picked) return null
  const isWord = 'pos' in word
  const example = isWord && examplesFor(word, course)[0]
  const options =
    picked === 'pair'
      ? []
      : [...(isWord ? course.vocab : course.sentences).values()].filter(
          (other) =>
            !other.needsReview &&
            (reverse ? [other.bxr] : [other.ru]).some((v) => normalize(v) === normalize(picked)),
        )
  const other = options.length === 1 ? options[0] : null
  const translation = reverse ? other?.ru : other?.bxr
  return (
    <div role="status" className="mb-3 mt-3 space-y-1 rounded-2xl bg-sky/10 p-3 text-sm">
      {translation && (
        <p>
          Вы выбрали «{picked}» — {translation}
          {/[.!?…]$/.test(translation) ? '' : '.'}
        </p>
      )}
      <p className="font-bold">
        Верно — {word.bxr} · {word.ru}
      </p>
      {explanation ? <p>{explanation}</p> : isWord && word.note && <p>{word.note}</p>}
      {example && (
        <p>
          Пример — {example.bxr} {example.ru}
        </p>
      )}
    </div>
  )
}

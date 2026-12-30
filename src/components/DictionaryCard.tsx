import { GrammarLinks } from '../features/grammar/GrammarLinks'
import { Link } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import { sceneAnswers } from '../data/scenes'
import { course } from '../data/course'
import type { Pos, VocabItem } from '../data/types'
import { examplesFor } from '../lib/dictionary'
import type { WordStat } from '../lib/progress'
import { Pronunciation } from './Pronunciation'

const partsOfSpeech: Record<Pos, string> = {
  noun: 'Существительное',
  verb: 'Глагол',
  adj: 'Прилагательное',
  adv: 'Наречие',
  phrase: 'Выражение',
  num: 'Числительное',
  pron: 'Местоимение',
  letter: 'Буква',
  sound: 'Звук',
}

export function DictionaryCard({ word, stat, review }: { word: VocabItem; stat: WordStat; review: string }) {
  const examples = examplesFor(word)
  const scene =
    !examples.length &&
    course.lessons.flatMap((lesson) => lesson.scenes ?? []).find((scene) => sceneAnswers(scene).includes(word.id))
  return (
    <section
      id={'word-' + word.id}
      aria-label={'Карточка слова ' + word.bxr}
      className="space-y-3 px-4 pb-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold">{partsOfSpeech[word.pos]}</span>
        <Pronunciation kind="word" id={word.id} text={word.bxr} />
      </div>
      <GrammarLinks vocabId={word.id} />
      {word.note && <p className="break-words">{word.note}</p>}
      {examples.map((example) => (
        <div key={example.id} className="rounded-xl bg-tg-secondary-bg p-3">
          <div className="flex items-center justify-between gap-2">
            <p lang="bxr" className="min-w-0 break-words text-base font-bold">
              {example.bxr}
            </p>
            <Pronunciation kind="sentence" id={example.id} text={example.bxr} />
          </div>
          <p className="mt-1 break-words">{example.ru}</p>
        </div>
      ))}
      {scene && (
        <div className="rounded-xl bg-tg-secondary-bg p-3">
          <p>{scene.prompt}</p>
          <p lang="bxr" className="mt-1 font-bold">
            {word.bxr}
          </p>
        </div>
      )}
      <p className="text-sm tabular-nums">
        Верных ответов — {Math.max(0, stat.seen - stat.errors)} из {stat.seen}
      </p>
      <Link
        to={review}
        state={{ fromDictionary: true }}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand/10 p-3 font-bold"
      >
        <RefreshCw size={16} className="text-brand" aria-hidden />
        Потренировать слово
      </Link>
    </section>
  )
}

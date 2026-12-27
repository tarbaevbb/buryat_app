import { Pronunciation } from '../../components/Pronunciation'
import type { VocabItem } from '../../data/types'

export function WordCard({ word }: { word: VocabItem }) {
  const letters = ['ө', 'ү', 'һ'].filter((letter) => word.bxr.toLowerCase().includes(letter))
  return (
    <section className="animate-pop-in mt-5 text-center">
      <h2 className="font-bold uppercase tracking-wide text-sky">
        {word.pos === 'phrase' ? 'Новое выражение' : 'Новое слово'}
      </h2>
      <div className="mt-5 rounded-3xl border-2 border-tg-secondary-bg px-4 py-10">
        <p className="text-3xl font-black">{word.bxr}</p>
        <p className="mt-3 text-xl">{word.ru}</p>
        <Pronunciation kind="word" id={word.id} text={word.bxr} />
        {word.explanation && <p className="mt-4 text-base leading-relaxed">{word.explanation}</p>}
      </div>
      {letters.length > 0 && (
        <div className="mt-6 rounded-2xl bg-sky/10 p-4">
          <p className="text-sm font-bold">Обратите внимание на написание</p>
          <p className="mt-1 text-xl">
            {Array.from(word.bxr, (c, i) =>
              letters.includes(c.toLowerCase()) ? (
                <strong key={i} className="text-sky">
                  {c}
                </strong>
              ) : (
                c
              ),
            )}
          </p>
          <p className="mt-2">
            {letters.map((letter) => letter + ' ≠ ' + { ө: 'о', ү: 'у', һ: 'х' }[letter]).join(' · ')}
          </p>
        </div>
      )}
    </section>
  )
}

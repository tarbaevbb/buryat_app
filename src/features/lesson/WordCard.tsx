import { Pronunciation } from '../../components/Pronunciation'
import type { VocabItem } from '../../data/types'

export function WordCard({ word }: { word: VocabItem }) {
  const letters = ['ө', 'ү', 'һ'].filter((letter) => word.bxr.toLowerCase().includes(letter))
  const examples = word.usageExamples
  return (
    <section className="animate-pop-in mt-5 text-center">
      <h2 className="font-bold uppercase tracking-wide text-sky">
        {word.pos === 'phrase' ? 'Новое выражение' : 'Новое слово'}
      </h2>
      <div className={`mt-5 rounded-3xl border-2 border-tg-secondary-bg ${examples?.length ? 'py-5' : 'px-4 py-10'}`}>
        <p className="text-3xl font-black">{word.bxr}</p>
        <p className="mt-3 text-xl">{word.ru}</p>
        <Pronunciation kind="word" id={word.id} text={word.bxr} />
        {word.explanation && (
          <p className={`mt-4 text-base leading-relaxed ${examples?.length ? 'px-4 text-left' : ''}`}>{word.explanation}</p>
        )}
        {!!examples?.length && (
          <div className="@container mt-4">
            <table className="w-full table-fixed text-left text-[13px] leading-snug [overflow-wrap:anywhere] @min-[20rem]:text-sm">
              <caption className="sr-only">Примеры употребления слова «{word.bxr}»</caption>
              <thead className="bg-tg-secondary-bg text-xs">
                <tr>
                  <th scope="col" className="w-[33%] py-2 pl-2 pr-1">Ситуация</th>
                  <th scope="col" className="px-1 py-2">Бурятский</th>
                  <th scope="col" className="w-[36%] py-2 pl-1 pr-2">Перевод</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-tg-secondary-bg">
                {examples.map((example, i) => (
                  <tr key={i}>
                    <th scope="row" className="py-2.5 pl-2 pr-1 font-normal">{example.situation}</th>
                    <td lang="bxr" className="px-1 py-2.5 font-bold">{example.bxr}</td>
                    <td className="py-2.5 pl-1 pr-2">{example.ru}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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

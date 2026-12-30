import { defaultUsageHeaders } from '../../data/wordSettings'
import { GrammarLinks } from '../grammar/GrammarLinks'
import { Pronunciation } from '../../components/Pronunciation'
import type { VocabItem } from '../../data/types'

export function WordCard({ word }: { word: VocabItem }) {
  const letters = ['ө', 'ү', 'һ'].filter((letter) => word.bxr.toLowerCase().includes(letter))
  const examples = word.usageExamples
  const headers = word.usageHeaders ?? defaultUsageHeaders(word)
  const cases = Boolean(examples?.[0]?.grammaticalCase)
  const comparison = Boolean(examples?.[0]?.usageNote)
  const parts = examples?.[0]?.situation === undefined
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
          <p className={`mt-4 text-base leading-relaxed ${examples?.length ? 'px-4 text-left' : 'text-balance'}`}>{word.explanation}</p>
        )}
        {!!examples?.length && (
          <div className="@container mt-4">
            <table className="w-full table-fixed text-left text-[13px] leading-snug [overflow-wrap:anywhere] @min-[20rem]:text-sm">
              <caption className="sr-only">{comparison ? 'Сравнение вариантов' : parts ? 'Разбор по частям' : 'Примеры употребления слова'} «{word.bxr}»</caption>
              <thead className="bg-tg-secondary-bg text-xs">
                <tr>
                  <th scope="col" className={comparison ? 'w-[24%] py-2 pl-2 pr-1' : cases ? 'w-[44%] py-2 pl-2 pr-1' : 'w-[33%] py-2 pl-2 pr-1'}>
                    {headers[0]}
                  </th>
                  {!parts && <th scope="col" className="px-1 py-2">{headers[1]}</th>}
                  <th scope="col" className={comparison ? 'w-[30%] py-2 px-1' : parts || cases ? 'py-2 pl-1 pr-2' : 'w-[36%] py-2 pl-1 pr-2'}>
                    {headers[parts ? 1 : 2]}
                  </th>
                  {comparison && <th scope="col" className="py-2 pl-1 pr-2">{headers[2]}</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-tg-secondary-bg">
                {examples.map((example, i) => (
                  <tr key={i}>
                    {parts ? (
                      <th scope="row" lang="bxr" className="py-2.5 pl-2 pr-1">{example.bxr}</th>
                    ) : (
                      <>
                        <th scope="row" className="py-2.5 pl-2 pr-1 font-normal">
                          {example.grammaticalCase ? (
                            <>
                              <span className="text-xs">{example.grammaticalCase}</span>{' '}
                              <strong className="block">{example.situation}</strong>
                            </>
                          ) : example.situation}
                        </th>
                        <td lang="bxr" className="px-1 py-2.5 font-bold">{example.bxr}</td>
                      </>
                    )}
                    <td className="py-2.5 pl-1 pr-2">{example.ru}</td>
                    {comparison && <td className="py-2.5 pl-1 pr-2">{example.usageNote}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <GrammarLinks vocabId={word.id} />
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

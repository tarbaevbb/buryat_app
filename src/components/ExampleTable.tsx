import type { WorkshopLine } from '../data/types'

export function ExampleTable({ rows, grammar = false }: { rows: WorkshopLine[]; grammar?: boolean }) {
  return (
    <table className="w-full table-fixed overflow-hidden rounded-2xl bg-tg-secondary-bg text-sm">
      <thead>
        <tr className="bg-teal-500/10 text-left">
          <th className="p-3">{grammar ? 'Пример' : 'По-бурятски'}</th>
          <th className="p-3">{grammar ? 'Пояснение' : 'По-русски'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((line, i) => (
          <tr className="border-t border-tg-bg" key={i}>
            <td lang="bxr" className="p-3 font-bold">
              {line.bxr}
            </td>
            <td className="p-3">{line.ru}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

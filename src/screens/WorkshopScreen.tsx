import { useCallback, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ChevronRight, Languages, MessagesSquare } from 'lucide-react'
import { PracticeHeader } from '../components/Practice'
import { PracticeSession } from '../features/practice/PracticeSession'
import { ExampleTable } from '../components/ExampleTable'
import { readPractice } from '../features/practice/progress'
import { course, original } from '../data/course'
import type { Workshop } from '../data/types'
import { useBackButton } from '../telegram/hooks'

const catalog = '/language-practice/workshops'
const workshops = original.workshops ?? []
export function WorkshopScreen() {
  const { unitId } = useParams()
  const navigate = useNavigate()
  const fromMap = useLocation().state?.fromMap
  const back = useCallback(() => {
    navigate(fromMap ? '/' : unitId ? catalog : '/language-practice', { replace: true })
  }, [fromMap, navigate, unitId])
  useBackButton(true, back)
  const item = workshops.find((w) => w.unitId === unitId)
  if (unitId && !item) return <Navigate to={catalog} replace />
  return (
    <main className="pt-safe pb-safe mx-auto max-w-lg px-4 break-words">
      <PracticeHeader title={item?.title ?? 'Тематические практикумы'} back={back} />
      {item ? (
        <PracticeSession
          key={unitId}
          item={item}
          backToList={
            <Link className="py-2 text-center font-bold" to={catalog} replace>
              Все практикумы
            </Link>
          }
        >
          <Material workshop={item} />
        </PracticeSession>
      ) : (
        <Catalog />
      )}
    </main>
  )
}

function Catalog() {
  return (
    <div className="grid gap-3 pb-8">
      <p className="mb-1 text-sm">
        Выберите любую тему. Результаты сохраняются на этом устройстве. Сердца и XP не меняются.
      </p>
      {course.units.map((unit) => {
        const item = workshops.find((w) => w.unitId === unit.id)
        if (!item) return null
        const { marks, best } = readPractice(item)
        const done = marks.filter(Boolean).length
        return (
          <Link
            key={unit.id}
            to={catalog + '/' + unit.id}
            className="flex items-center gap-3 rounded-2xl border-2 border-tg-secondary-bg p-4"
          >
            <span aria-hidden className="text-2xl">
              {unit.emoji}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold opacity-70">
                Раздел {unit.index + 1} ·{' '}
                {done ? 'Выполнено ' + done + ' из ' + marks.length : 'Заданий ' + marks.length}
              </p>
              <h2 className="my-1 text-lg font-black">{item.title}</h2>
              <p className="text-sm">{item.goal}</p>
              {best !== null && (
                <p className="mt-2 text-sm font-bold">
                  Лучший результат · {best} из {marks.length}
                </p>
              )}
            </div>
            <ChevronRight size={18} aria-hidden />
          </Link>
        )
      })}
    </div>
  )
}

function Material({ workshop }: { workshop: Workshop }) {
  const [translate, setTranslate] = useState(false)
  return (
    <div className="grid gap-4">
      <p className="font-bold">{workshop.goal}</p>
      <p>{workshop.theory}</p>
      <ExampleTable rows={workshop.examples} />
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-black">
          <MessagesSquare size={19} aria-hidden />
          Диалог
        </h2>
        <button
          className="flex min-h-11 items-center gap-1 text-sm font-bold"
          aria-pressed={translate}
          onClick={() => setTranslate(!translate)}
        >
          <Languages size={17} aria-hidden />
          {translate ? 'Скрыть перевод' : 'Показать перевод'}
        </button>
      </div>
      <div className="grid gap-2">
        {workshop.dialogue.map((line, i) => (
          <div
            key={i}
            className={
              'max-w-[90%] rounded-2xl px-4 py-2 ' +
              (i % 2
                ? 'justify-self-end rounded-br-sm bg-teal-500/15'
                : 'justify-self-start rounded-bl-sm bg-tg-secondary-bg')
            }
          >
            <p lang="bxr" className="font-semibold">
              {line.bxr}
            </p>
            {translate && <p className="mt-1 text-sm opacity-80">{line.ru}</p>}
          </div>
        ))}
      </div>
    </div>
  )
}

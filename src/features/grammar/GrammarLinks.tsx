import { BookOpenText } from 'lucide-react'
import { Link, useInRouterContext, useLocation } from 'react-router-dom'
import { grammar } from './catalog'

interface Props {
  vocabId?: string
  sentenceId?: string
  ruleId?: string
}

export function GrammarLinks({ vocabId, sentenceId, ruleId }: Props) {
  // Предпросмотр в редакторе работает без маршрутизатора приложения.
  const routed = useInRouterContext()
  if (!routed) return null
  const items = grammar.filter(
    (lesson) =>
      (vocabId && lesson.vocabIds.includes(vocabId)) ||
      (sentenceId && lesson.sentenceIds.includes(sentenceId)) ||
      ruleId === lesson.id,
  )
  if (!items.length) return null
  return (
    <nav aria-label="Связанные правила" className="mt-4 flex flex-wrap gap-2">
      {items.map((lesson) => (
        <RuleLink key={lesson.id} id={lesson.id} title={lesson.title} />
      ))}
    </nav>
  )
}

function RuleLink({ id, title }: { id: string; title: string }) {
  const location = useLocation()
  return (
    <Link
      to={'/grammar/' + id}
      state={{ grammarOrigin: location }}
      aria-label={'Изучить правило «' + title + '»'}
      className="flex min-h-11 items-center gap-2 rounded-xl bg-teal-500/10 px-3 py-2 text-left text-sm font-bold text-tg-text"
    >
      <BookOpenText aria-hidden size={17} className="shrink-0" />
      <span className="flex-1">{title}</span>
    </Link>
  )
}

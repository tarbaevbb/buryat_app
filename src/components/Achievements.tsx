import { course } from '../data/course'
import { examBests } from '../features/exam/records'
import { knownWordCount } from '../lib/srs'
import { useProgress } from '../store/progressStore'

export function Achievements() {
  const { lessons, wordStats, xp } = useProgress()
  const items: [string, string, number, number][] = [
    ['👋', 'Первый урок', Object.keys(lessons).length, 1],
    ['⭐', 'Идеальный результат', Object.values(lessons).filter((l) => l.score === 100).length, 1],
    ['📚', 'Знакомые слова', knownWordCount(wordStats), 50],
    ['⚡', 'Опыт', xp, 500],
    ['🏅', 'Медаль за экзамен', Object.values(examBests()).filter((score) => score >= 70).length, 1],
    ['🏆', 'Весь курс', course.lessons.filter((l) => lessons[l.id]).length, course.lessons.length],
  ]
  return (
    <section className="mb-5">
      <h2 className="mb-3 font-black">
        Достижения · {items.filter(([, , n, max]) => n >= max).length} из {items.length}
      </h2>
      <ul className="grid grid-cols-2 gap-2">
        {items.map(([icon, label, n, max]) => (
          <li key={label} className={'rounded-2xl p-3 ' + (n >= max ? 'bg-gold/15' : 'bg-tg-secondary-bg')}>
            <span className={'text-2xl ' + (n < max ? 'grayscale' : '')} aria-hidden>
              {icon}
            </span>
            <p className="mt-1 text-sm font-bold">{label}</p>
            <p className="text-xs">{n >= max ? 'Получено' : n + ' / ' + max}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

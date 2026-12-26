import { Link } from 'react-router-dom'
import { getLesson } from '../../data/course'
import { useProgress } from '../../store/progressStore'
import { latestCheckpoint } from './checkpoint'

export function ResumeLesson() {
  const saved = latestCheckpoint(useProgress.getState())
  const lesson = saved && getLesson(saved.position.lessonId)
  if (!lesson || !saved) return null
  return (
    <Link to={'/lesson/' + lesson.id} className="mb-5 block rounded-2xl border-2 border-sky/40 bg-sky/10 p-4">
      <span className="font-bold text-sky">Продолжить урок →</span>
      <p>
        {lesson.title} · {saved.position.index + Number(saved.position.phase === 'checked')} из {saved.total}
      </p>
    </Link>
  )
}

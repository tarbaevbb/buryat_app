import { useNavigate, useParams } from 'react-router-dom'
import { LessonScreen } from '../features/lesson/LessonScreen'

/** Обёртка маршрута /lesson/:lessonId. */
export function LessonRoute() {
  const { lessonId = '' } = useParams()
  const navigate = useNavigate()
  return (
    <LessonScreen
      key={lessonId}
      lessonId={lessonId}
      onExit={() => navigate('/', { replace: true })}
      onCompletedExit={() => navigate('/', { replace: true, state: { completedLessonId: lessonId } })}
    />
  )
}

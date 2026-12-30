import { UpdatedExercisesScreen } from './screens/UpdatedExercisesScreen'
import { NewWordsScreen } from './screens/NewWordsScreen'
import { GrammarScreen } from './screens/GrammarScreen'
import { ButtonsPaused } from './telegram/hooks'
import { WorkshopScreen } from './screens/WorkshopScreen'
import { ExamScreen, LanguagePracticeScreen } from './screens/ExamScreen'
import { useEffect, useRef } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { LearnPathScreen } from './screens/LearnPathScreen'
import { ReviewScreen } from './screens/ReviewScreen'
import { LeaderboardScreen } from './screens/LeaderboardScreen'
import { WordListScreen } from './screens/WordListScreen'
import { ProfileScreen } from './screens/ProfileScreen'
import { LessonRoute } from './screens/LessonRoute'
import { BottomNav } from './components/BottomNav'
import { useProgress } from './store/progressStore'
import { getLesson } from './data/course'
import { startParam, tgUser } from './telegram/init'

export default function App() {
  const current = useLocation()
  // Оставляем исходный маршрут смонтированным при переходе по ссылке с карточки.
  const origin = current.pathname.startsWith('/grammar/') && current.state?.grammarOrigin
  const location = origin || current
  const navigate = useNavigate()
  const setDisplayName = useProgress((s) => s.setDisplayName)
  const displayName = useProgress((s) => s.displayName)

  // Имя из Telegram — один раз, если пользователь ещё не задал своё.
  useEffect(() => {
    const tg = tgUser()
    if (!displayName && tg?.first_name) setDisplayName(tg.first_name)
  }, [displayName, setDisplayName])

  const launchHandled = useRef(false)
  // Deep link: t.me/<bot>/<app>?startapp=lesson_u3l2
  useEffect(() => {
    if (launchHandled.current) return
    launchHandled.current = true
    const param = startParam() || new URLSearchParams(window.location.search).get('startapp')
    if (param === 'review') navigate('/review', { replace: true })
    const match = param ? /^lesson_(.+)$/.exec(param) : null
    if (match && getLesson(match[1])) navigate(`/lesson/${match[1]}`, { replace: true })
  }, [navigate])

  const inLesson =
    location.pathname === '/grammar' ||
    location.pathname.startsWith('/grammar/') ||
    location.pathname.startsWith('/lesson/') ||
    location.pathname.startsWith('/exam/') ||
    location.pathname === '/new-words' ||
    location.pathname === '/updated-exercises' ||
    location.pathname === '/language-practice' ||
    location.pathname.startsWith('/language-practice/')

  return (
    <div className={`flex flex-col ${location.pathname === '/' ? 'h-full' : 'min-h-dvh'}`}>
      <div className="min-h-0 flex-1">
        <ButtonsPaused.Provider value={!!origin}>
          {/* Карте нужен исходный тип навигации REPLACE для возврата к пройденному уроку. */}
          <Routes location={location.pathname === '/' ? undefined : location}>
            <Route path="/grammar/:ruleId?" element={<GrammarScreen />} />
            <Route path="/" element={<LearnPathScreen />} />
            <Route path="/lesson/:lessonId" element={<LessonRoute />} />
            <Route path="/exam/:unitId" element={<ExamScreen />} />
            <Route path="/updated-exercises" element={<UpdatedExercisesScreen />} />
            <Route path="/new-words" element={<NewWordsScreen key={location.key} />} />
            <Route path="/language-practice" element={<LanguagePracticeScreen />} />
            <Route path="/language-practice/workshops/:unitId?" element={<WorkshopScreen />} />
            <Route path="/review" element={<ReviewScreen />} />
            <Route path="/leaderboard" element={<LeaderboardScreen />} />
            <Route path="/profile" element={<ProfileScreen />} />
            <Route path="/profile/known-words" element={<WordListScreen kind="known" />} />
            <Route path="/profile/weak-words" element={<WordListScreen kind="weak" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ButtonsPaused.Provider>
        {origin && (
          <Routes>
            <Route path="/grammar/:ruleId" element={<GrammarScreen overlay />} />
          </Routes>
        )}
      </div>
      {!inLesson && <BottomNav />}
    </div>
  )
}

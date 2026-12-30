import { BookOpen, BookOpenText, ChevronRight, GraduationCap, Languages } from 'lucide-react'
import { DailyGoal } from '../components/DailyGoal'
import { useLayoutEffect, useMemo, useRef } from 'react'
import { updatedLessons } from '../data/updatedExercises'
import { missingWords } from '../data/courseUpdates'
import { ResumeLesson } from '../features/lesson/ResumeLesson'
import { examBests } from '../features/exam/records'
import { medal } from '../features/exam/questions'
import { dueWords } from '../lib/srs'
import { useToday } from '../hooks/useToday'
import { motion } from 'framer-motion'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { course, original } from '../data/course'
import { useProgress } from '../store/progressStore'
import { TopBar } from '../components/TopBar'
import { SkillNode } from '../components/SkillNode'
import { Hearts } from '../components/Hearts'
import type { Lesson } from '../data/types'

/**
 * Карта обучения: разделы сверху вниз, внутри — «тропинка» из узлов.
 * Доступны пройденные уроки и первый непройденный в порядке курса.
 */
export function LearnPathScreen() {
  const navigate = useNavigate()
  const { state } = useLocation()
  // Не повторяем автопрокрутку при перезагрузке и возврате по истории браузера.
  const completedId = useNavigationType() === 'REPLACE' ? state?.completedLessonId : undefined
  const path = useRef<HTMLElement>(null)
  const completedNode = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const list = path.current
    const node = completedNode.current
    if (!list || !node) return
    // Прокручиваем саму карту, чтобы сброс позиции окна WebView не сдвинул урок.
    list.scrollTop = node.offsetTop - (list.clientHeight - node.offsetHeight) / 2
  }, [completedId])

  const today = useToday()
  const best = examBests()
  const due = useProgress((s) => dueWords(s.wordStats, today).length)
  const lessons = useProgress((s) => s.lessons)

  // Сохранённые результаты старой версии могут идти с пропусками.
  // Повторение доступно для пройденных уроков, новый урок только один.
  const missing = missingWords(course, lessons)
  const updates = useMemo(() => updatedLessons(course, lessons), [lessons])
  const updatedIds = new Set(updates.map((u) => u.lesson.id))
  const firstUnfinished = course.lessons.find((lesson) => !lessons[lesson.id])?.id

  return (
    <div className="flex h-full flex-col">
      <TopBar showXp />

      <main ref={path} className="relative min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-8">
        <div className="mb-5">
          <Hearts />
        </div>

        <ResumeLesson />
        <DailyGoal />

        {!!updates.length && (
          <section className="mb-5 rounded-2xl border-2 border-sky/30 bg-sky/10 p-4">
            <h2 className="font-black">Обновлено уроков · {updates.length}</h2>
            <p className="mt-2 text-sm">
              Тренировка по новым материалам. Ваш прогресс сохранён. Сердца не расходуются, XP не начисляются.
            </p>
            <button
              type="button"
              className="mt-3 min-h-11 w-full rounded-xl bg-teal-700 px-3 py-2 font-bold text-white"
              onClick={() => navigate('/updated-exercises')}
            >
              Пройти обновлённые задания · {updates.reduce((n, u) => n + u.tasks.length, 0)}
            </button>
          </section>
        )}

        {!!missing.length && (
          <section className="mb-5 rounded-2xl bg-sky/10 p-4">
            <h2 className="font-black">Новых слов в пройденных уроках · {missing.length}</h2>
            <p className="my-2 text-sm">До пяти слов за подход. Результаты уроков сохранятся.</p>
            <button className="min-h-11 font-bold text-tg-link" onClick={() => navigate('/new-words')}>
              Изучить новые слова
            </button>
          </section>
        )}

        {due > 0 && (
          <button
            type="button"
            onClick={() => navigate('/review')}
            className="mb-5 flex w-full items-center justify-between gap-3 rounded-2xl bg-brand/10 p-4 text-left font-bold"
          >
            <span>Повторить сегодня · {due}</span>
            <span className="text-brand">Начать →</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/language-practice')}
          className="mb-5 flex w-full items-center gap-3 rounded-2xl border-2 border-tg-secondary-bg px-4 py-3 text-left"
        >
          <Languages className="shrink-0 text-brand" size={24} aria-hidden />
          <span className="flex-1">
            <span className="block font-bold">Бурятский тренажёр</span>
            <span className="block text-xs text-tg-hint">
              Практикумы · буквы · ввод · картинки · пропуски
            </span>
          </span>
          <ChevronRight size={18} className="shrink-0 text-tg-hint" aria-hidden />
        </button>

        {!!original.grammar?.length && (
          <button
            type="button"
            onClick={() => navigate('/grammar')}
            className="mb-5 flex w-full items-center gap-3 rounded-2xl border-2 border-tg-secondary-bg px-4 py-3 text-left"
          >
            <BookOpenText className="shrink-0 text-teal-500" size={24} aria-hidden />
            <span className="flex-1">
              <span className="block font-bold">Грамматика</span>
              <span className="block text-xs text-tg-hint">Правила · примеры · упражнения</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-tg-hint" aria-hidden />
          </button>
        )}

        {course.units.map((unit) => {
          const unitLessons: Lesson[] = unit.lessonIds
            .map((id) => course.lessons.find((l) => l.id === id))
            .filter((l): l is Lesson => Boolean(l))
          const done = unitLessons.filter((l) => lessons[l.id]).length
          const unlocked = done === unitLessons.length
          const record = best[unit.id]
          const workshop = original.workshops?.find((item) => item.unitId === unit.id)

          return (
            <section key={unit.id} className="mb-8">
              <div
                className="mb-4 rounded-2xl p-4 text-white"
                style={{ background: unit.color, boxShadow: `0 4px 0 0 ${unit.colorShadow}` }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-widest opacity-80">
                      Раздел {unit.index + 1}
                    </p>
                    <h2 className="text-lg font-black">{unit.titleBxr}</h2>
                    <p className="text-sm opacity-90">{unit.title}</p>
                  </div>
                  <span className="text-3xl">{unit.emoji}</span>
                </div>
                <p className="mt-2 text-xs opacity-90">{unit.description}</p>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/30">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${(done / unitLessons.length) * 100}%` }}
                  />
                </div>
                <p className="mt-1 text-[11px] font-bold opacity-90">
                  {done} из {unitLessons.length} уроков
                </p>
              </div>

              <div className="flex flex-col items-center gap-5">
                {unitLessons.map((lesson, i) => (
                  <motion.div
                    key={lesson.id}
                    ref={lesson.id === completedId ? completedNode : undefined}
                    initial={lesson.id === completedId ? false : { opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.04 }}
                  >
                    <SkillNode
                      lesson={lesson}
                      index={i}
                      updated={updatedIds.has(lesson.id)}
                      result={lessons[lesson.id]}
                      unlocked={Boolean(lessons[lesson.id]) || lesson.id === firstUnfinished}
                      active={lesson.id === firstUnfinished}
                      color={unit.color}
                      colorShadow={unit.colorShadow}
                      onClick={() => navigate(`/lesson/${lesson.id}`)}
                    />
                  </motion.div>
                ))}
              </div>
              <button
                type="button"
                disabled={!unlocked}
                onClick={() => navigate('/exam/' + unit.id)}
                className="mt-6 flex w-full items-center gap-3 rounded-2xl bg-tg-secondary-bg p-4 text-left disabled:text-tg-hint"
              >
                <GraduationCap aria-hidden className="shrink-0" size={26} />
                <span className="flex-1">
                  <span className="block font-black">Мини-экзамен · Раздел {unit.index + 1}</span>
                  <span className="text-sm">
                    {!unlocked
                      ? done === unitLessons.length - 1
                        ? `Завершите урок ${unitLessons.findIndex((l) => !lessons[l.id]) + 1}, чтобы открыть экзамен`
                        : 'После всех уроков раздела'
                      : record === undefined
                        ? 'Проверить знания без подсказок'
                        : 'Рекорд ' + record + '% ' + medal(record)}
                  </span>
                </span>
                {unlocked && <ChevronRight size={18} aria-hidden />}
              </button>
              {unlocked && workshop && (
                <button
                  type="button"
                  className="mt-3 flex w-full items-center gap-3 rounded-2xl bg-teal-500/10 p-4 text-left"
                  onClick={() => navigate('/language-practice/workshops/' + unit.id, { state: { fromMap: true } })}
                >
                  <BookOpen size={24} aria-hidden />
                  <span className="flex-1">
                    <span className="block font-black">Практикум · {workshop.title}</span>
                    <span className="text-sm">Закрепить тему в диалоге</span>
                  </span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              )}
            </section>
          )
        })}
      </main>
    </div>
  )
}

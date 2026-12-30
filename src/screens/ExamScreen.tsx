import { GrammarLinks } from '../features/grammar/GrammarLinks'
import { extraTopics, extraQuestions, type ExtraTopic } from '../features/exam/extraPractice'
import { CourseReport } from '../components/CourseReport'
import { Pronunciation } from '../components/Pronunciation'
import { useCallback, useState } from 'react'
import { BuryatInput, PracticeHeader } from '../components/Practice'
import { BookOpen, ChevronRight } from 'lucide-react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { Button, OptionCard } from '../components/Button'
import { getLesson, getUnit, original } from '../data/course'
import {
  examQuestions,
  isCorrectAnswer,
  medal,
  practiceQuestions,
  topics,
  type Question,
  type Topic,
} from '../features/exam/questions'
import { recordExam } from '../features/exam/records'
import { normalize } from '../lib/normalize'
import { useProgress } from '../store/progressStore'
import { useBackButton } from '../telegram/hooks'

const pageStyle = 'pt-safe pb-safe mx-auto max-w-lg px-4'
const allTopics = { ...topics, ...extraTopics }
type PracticeTopic = Topic | ExtraTopic
const instructions: Record<PracticeTopic, string> = {
  pictures: 'Выберите картинку к слову',
  missing: 'Вставьте слово по переводу',
  listening: 'Послушайте запись и выберите перевод',
  letters: 'Вставьте пропущенную букву',
  length: 'Выберите одну или две гласные',
  harmony: 'Подберите подходящий вариант по гласным слова',
  endings: 'Закончите реплику по переводу',
  typing: 'Напишите по-бурятски',
}

export function ExamScreen() {
  const { unitId = '' } = useParams()
  const unit = getUnit(unitId)
  const lessons = useProgress((s) => s.lessons)
  const navigate = useNavigate()
  const back = useCallback(() => navigate('/', { replace: true }), [navigate])
  useBackButton(true, back)
  if (!unit || !unit.lessonIds.every((id) => lessons[id])) return <Navigate to="/" replace />
  return (
    <Quiz
      key={unitId}
      unitId={unitId}
      title={'Экзамен · ' + unit.title}
      makeQuestions={() => examQuestions(unit, Date.now())}
      back={back}
    />
  )
}

export function LanguagePracticeScreen() {
  const [topic, setTopic] = useState<PracticeTopic | null>(null)
  const navigate = useNavigate()
  const back = useCallback(() => navigate('/', { replace: true }), [navigate])
  const toTopics = useCallback(() => setTopic(null), [])
  useBackButton(true, topic ? toTopics : back)
  const listeningAvailable = extraQuestions('listening', 0).length > 0
  if (topic)
    return (
      <Quiz
        topic={topic}
        title={allTopics[topic]}
        makeQuestions={() =>
          topic in extraTopics
            ? extraQuestions(topic as ExtraTopic, Date.now())
            : practiceQuestions(topic as Topic, Date.now())
        }
        back={toTopics}
      />
    )

  return (
    <main className={pageStyle}>
      <PracticeHeader title="Бурятский тренажёр" back={back} />
      <p className="mb-5 text-sm text-tg-hint">
        Слова и фразы из всех разделов. Можно заниматься без потери сердец.
      </p>
      <div className="grid gap-3">
        {!!original.workshops?.length && (
          <Link
            to="/language-practice/workshops"
            className="flex items-center gap-3 rounded-2xl bg-teal-500/10 p-4"
          >
            <BookOpen size={24} className="shrink-0" aria-hidden />
            <span className="flex-1">
              <span className="block font-black">Тематические практикумы</span>
              <span className="text-sm">Диалоги и задания по разделам курса</span>
            </span>
            <ChevronRight size={18} className="shrink-0" aria-hidden />
          </Link>
        )}
        {(Object.keys(allTopics) as PracticeTopic[]).map((key) => (
          <button
            key={key}
            disabled={key === 'listening' && !listeningAvailable}
            type="button"
            onClick={() => setTopic(key)}
            className="flex items-center justify-between gap-3 rounded-2xl bg-tg-secondary-bg p-4 text-left"
          >
            <span>
              <span className="block font-black">{allTopics[key]}</span>
              <span className="text-sm text-tg-hint">
                {key === 'listening' && !listeningAvailable
                  ? 'Откроется после добавления записей носителей'
                  : instructions[key]}
              </span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-tg-hint" aria-hidden />
          </button>
        ))}
      </div>
    </main>
  )
}

interface QuizProps {
  topic?: PracticeTopic
  unitId?: string
  title: string
  makeQuestions: () => Question[]
  back: () => void
}

function Quiz({ topic, unitId, title, makeQuestions, back }: QuizProps) {
  const [questions, setQuestions] = useState(makeQuestions)
  const [answers, setAnswers] = useState<string[]>([])
  const [selected, setSelected] = useState('')
  const [checked, setChecked] = useState(false)
  const question = questions[answers.length]
  const incorrect = questions.filter(
    (q, i) => i < answers.length && !isCorrectAnswer(q, answers[i]),
  )
  const percent = Math.round((100 * (questions.length - incorrect.length)) / questions.length)
  const recommendationIds = Array.from(new Set(incorrect.map((q) => q.lessonId)))
  const finish = () => {
    if (!normalize(selected)) return
    if (topic && !checked) {
      setChecked(true)
      return
    }
    if (unitId && answers.length + 1 === questions.length) {
      const mistakes = incorrect.length + Number(!isCorrectAnswer(question, selected))
      recordExam(unitId, Math.round((100 * (questions.length - mistakes)) / questions.length))
    }
    setAnswers([...answers, selected])
    setSelected('')
    setChecked(false)
    document.scrollingElement?.scrollTo?.(0, 0)
  }
  return (
    <main className={pageStyle}>
      <PracticeHeader title={title} back={back} />
      {questions.length === 0 ? (
        <p>
          {topic === 'listening'
            ? 'Аудирование появится, когда в курсе будут записи носителей. Пока попробуйте задания по картинкам.'
            : 'В этой теме пока нет заданий.'}
        </p>
      ) : question ? (
        <div className="grid gap-4 pb-8">
          <div>
            <p className="mb-2 text-sm font-bold text-tg-hint">
              Задание {answers.length + 1} из {questions.length}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-tg-secondary-bg">
              <div
                className="h-full bg-brand"
                style={{ width: (100 * answers.length) / questions.length + '%' }}
              />
            </div>
          </div>
          <div className="rounded-2xl bg-tg-secondary-bg p-5 text-center">
            <p className="text-sm text-tg-hint">{topic ? instructions[topic] : 'Выберите перевод'}</p>
            {topic === 'listening' ? (
              <div className="mt-3">
                <Pronunciation
                  key={answers.length}
                  hideText
                  kind={question.sentence ? 'sentence' : 'word'}
                  id={question.word.id}
                  text={question.word.bxr}
                />
              </div>
            ) : (
              <p className="mt-2 break-words text-xl font-black">{question.prompt}</p>
            )}
            {question.hint && <p className="mt-2 text-sm">{question.hint}</p>}
          </div>
          {question.options ? (
            <div className={topic === 'pictures' ? 'grid grid-cols-2 gap-3' : 'grid gap-3'}>
              {question.options.map((option) => (
                <OptionCard
                  key={option}
                  state={
                    checked && isCorrectAnswer(question, option)
                      ? 'correct'
                      : option === selected
                        ? checked
                          ? 'wrong'
                          : 'selected'
                        : 'idle'
                  }
                  disabled={checked}
                  onClick={() => setSelected(option)}
                >
                  {topic === 'pictures' ? (
                    <span className="block py-3 text-center text-5xl">{option}</span>
                  ) : (
                    option
                  )}
                </OptionCard>
              ))}
            </div>
          ) : (
            <BuryatInput value={selected} onChange={setSelected} disabled={checked} onEnter={finish} />
          )}
          {checked && (
            <div role="status" className="rounded-xl bg-tg-secondary-bg p-4">
              <p className="font-black">
                {isCorrectAnswer(question, selected) ? 'Верно!' : 'Вспомните написание'}
              </p>
              <p>
                {question.word.bxr} — {question.word.ru}
              </p>
              {topic !== 'listening' && (
                <Pronunciation
                  kind={question.sentence ? 'sentence' : 'word'}
                  id={question.word.id}
                  text={question.word.bxr}
                />
              )}
              {question.word.explanation && <p className="mt-2 text-sm">{question.word.explanation}</p>}
            </div>
          )}
          <Button onClick={finish} disabled={!normalize(selected)}>
            {topic && !checked
              ? 'Проверить'
              : answers.length + 1 === questions.length
                ? 'К результатам'
                : 'Дальше'}
          </Button>
          {topic && (
            <GrammarLinks
              ruleId={topic === 'harmony' ? 'harmony' : topic === 'length' ? 'vowels' : undefined}
              vocabId={question.sentence ? undefined : question.word.id}
              sentenceId={question.sentence ? question.word.id : undefined}
            />
          )}
          <CourseReport
            key={answers.length}
            lesson={question.lessonId}
            task={
              (topic ?? 'exam') + ' · ' + question.word.id + ' · ' + question.prompt + ' → ' + question.answer
            }
          />
          {unitId && (
            <p className="text-center text-sm text-tg-hint">
              Одна попытка на вопрос. Разбор в конце, без изменения XP и сердец.
            </p>
          )}
        </div>
      ) : (
        <div className="grid gap-4 pb-8">
          <div className="rounded-2xl bg-tg-secondary-bg p-5 text-center" role="status">
            <h2 className="text-2xl font-black">
              {(unitId && medal(percent)) || (incorrect.length ? 'Есть что повторить' : 'Отличная работа!')}
            </h2>
            <p className="mt-2 font-bold">
              Верно {questions.length - incorrect.length} из {questions.length} · {percent}%
            </p>
            {unitId && (
              <p className="mt-2 text-sm text-tg-hint">
                Бронза с 70%, серебро с 85%, золото за 100%. Рекорд хранится на этом устройстве.
              </p>
            )}
          </div>
          <Button
            onClick={() => {
              setQuestions(makeQuestions())
              setAnswers([])
            }}
          >
            {unitId ? 'Пересдать' : 'Ещё подход'}
          </Button>
          <Button onClick={back} variant="plain">
            {unitId ? 'К урокам' : 'К темам'}
          </Button>
          {unitId && !!recommendationIds.length && (
            <section>
              <h2 className="mb-2 font-black">Что повторить</h2>
              {recommendationIds.map((id) => (
                <Link
                  key={id}
                  to={'/lesson/' + id}
                  replace
                  className="flex items-center justify-between gap-2 border-b border-tg-secondary-bg py-3 font-bold text-tg-link"
                >
                  {getLesson(id)?.title}
                  <ChevronRight size={18} aria-hidden />
                </Link>
              ))}
            </section>
          )}
          {!!incorrect.length && (
            <section>
              <h2 className="mb-2 font-black">Разбор ошибок</h2>
              {questions.map((q, index) =>
                !incorrect.includes(q) ? null : (
                  <div key={q.word.id} className="mb-2 rounded-xl bg-tg-secondary-bg p-3">
                    <p className="font-bold">
                      {q.word.bxr} — {q.word.ru}
                    </p>
                    <p className="text-sm text-tg-hint">Ваш ответ — {answers[index]}</p>
                    {q.word.explanation && <p className="mt-2 text-sm">{q.word.explanation}</p>}
                    <Pronunciation kind={q.sentence ? 'sentence' : 'word'} id={q.word.id} text={q.word.bxr} />
                  </div>
                ),
              )}
            </section>
          )}
        </div>
      )}
    </main>
  )
}

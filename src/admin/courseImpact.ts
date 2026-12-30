import { generateExercises } from '../data/exercises'
import { exerciseVersions, revisionTaskKey, practiceVersion, type PracticeSet } from '../data/exerciseVersions'
import { buildCourse, type Content } from '../data/course'

export function courseImpact(before: Content, after: Content) {
  const previous = buildCourse(before)
  const current = buildCourse(after)
  const notices: string[] = []
  function checkPractice(label: string, old: PracticeSet | undefined, item: PracticeSet) {
    if (old && practiceVersion(old) !== practiceVersion(item))
      notices.push(label + ' · «' + item.title + '». После публикации изменённых заданий результат будет сброшен.')
  }
  for (const rule of after.grammar ?? [])
    checkPractice('Грамматика', before.grammar?.find((item) => item.id === rule.id), rule)
  for (const workshop of after.workshops ?? [])
    checkPractice('Практикум', before.workshops?.find((item) => item.unitId === workshop.unitId), workshop)
  for (const [index, lesson] of current.lessons.entries()) {
    const oldIndex = previous.lessons.findIndex((l) => l.id === lesson.id)
    const old = previous.lessons[oldIndex]
    if (!old) notices.push('Новый урок «' + lesson.title + '» откроется под номером ' + (index + 1) + '.')
    else {
      if (oldIndex !== index || old.unitId !== lesson.unitId)
        notices.push(
          '«' + lesson.title + '» меняет порядок открытия · ' + (oldIndex + 1) + ' → ' + (index + 1),
        )
      const revision = exerciseVersions[lesson.id]
      if (revision) {
        const tasks = generateExercises(lesson.id, 10, {}, current)
        const available = new Set(tasks.map(revisionTaskKey))
        const missing = revision.tasks.filter((key) => !available.has(key))
        if (missing.length)
          notices.push(
            '«' + lesson.title + '» · Тренировка обновлённого урока станет недоступна. ' +
            'Проверьте задания в lessonRevisions.json — ' + missing.join(', '),
          )
      }
      const added = lesson.newVocabIds.filter((id) => !old.newVocabIds.includes(id))
      if (added.length)
        notices.push(
          '«' +
            lesson.title +
            '» · в отдельную тренировку попадут незнакомые слова из списка — ' +
            added.map((id) => current.vocab.get(id)?.bxr).join(', '),
        )
      const removed = old.newVocabIds.filter((id) => !lesson.newVocabIds.includes(id))
      if (removed.length)
        notices.push(
          '«' +
            lesson.title +
            '» · убраны или перенесены слова — ' +
            removed.join(', ') +
            '. Статистика сохранится.',
        )
    }
  }
  for (const lesson of previous.lessons)
    if (!current.lessons.some((l) => l.id === lesson.id))
      notices.push('Урок «' + lesson.title + '» исчезнет с карты. Сохраните его ID.')
  for (const word of after.vocab) {
    const old = previous.vocab.get(word.id)
    if (!old || (old.bxr === word.bxr && old.ru === word.ru)) continue
    const titles = current.lessons.filter((l) => l.vocabIds.includes(word.id)).map((l) => l.title)
    notices.push(
      word.id +
        ' · «' +
        old.bxr +
        ' — ' +
        old.ru +
        '» → «' +
        word.bxr +
        ' — ' +
        word.ru +
        '». Если это другое слово, создайте новый ID. При исправлении сохранится прежняя статистика. ' +
        titles.join(', '),
    )
  }
  return notices
}

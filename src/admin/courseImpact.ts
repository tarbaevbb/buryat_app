import { buildCourse, type Content } from '../data/course'

export function courseImpact(before: Content, after: Content) {
  const previous = buildCourse(before)
  const current = buildCourse(after)
  const notices: string[] = []
  for (const rule of after.grammar ?? []) {
    const old = before.grammar?.find((item) => item.id === rule.id)
    if (old && JSON.stringify(rule.tasks) !== JSON.stringify(old.tasks))
      notices.push('Грамматика · «' + rule.title + '». После публикации изменённых заданий результат этого урока будет сброшен.')
  }
  for (const [index, lesson] of current.lessons.entries()) {
    const oldIndex = previous.lessons.findIndex((l) => l.id === lesson.id)
    const old = previous.lessons[oldIndex]
    if (!old) notices.push('Новый урок «' + lesson.title + '» откроется под номером ' + (index + 1) + '.')
    else {
      if (oldIndex !== index || old.unitId !== lesson.unitId)
        notices.push(
          '«' + lesson.title + '» меняет порядок открытия · ' + (oldIndex + 1) + ' → ' + (index + 1),
        )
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

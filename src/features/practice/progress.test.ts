import { afterEach, expect, it } from 'vitest'
import { original } from '../../data/course'
import { account } from '../../lib/accountStorage'
import { clearPracticeResults, isAccepted, readPractice, savePractice } from './progress'

afterEach(clearPracticeResults)

it('переносит результаты прежнего урока и практикума, сохраняет их при правке пояснения', () => {
  for (const [group, id, version, item] of [
    ['grammar', 'order', 1702172526, original.grammar!.find((g) => g.id === 'order')!],
    ['workshops', 'u5', 2356856120, original.workshops!.find((w) => w.unitId === 'u5')!],
  ] as const) {
    const saved = { marks: item.tasks.map(() => 'correct' as const), best: item.tasks.length }
    localStorage.setItem(account.progress + ':' + group + '-v1', JSON.stringify({ [id]: { ...saved, version } }))
    expect(readPractice(item)).toEqual(saved)
    savePractice(item, saved)
    const tasks = item.tasks.map((t) => ({ ...t, explanation: 'Новое пояснение' }))
    expect(readPractice({ ...item, tasks })).toEqual(saved)
    expect(readPractice({ ...item, tasks: tasks.reverse() }).best).toBeNull()
  }
})

it('проверяет краткую основу уһа и запрошенную форму на -б', () => {
  for (const id of ['order', 'accusative', 'personal', 'verbs']) {
    const water = id === 'order' || id === 'accusative'
    const task = original.grammar!.find((g) => g.id === id)!.tasks.find((t) =>
      t.prompt.includes(water ? 'Би ___ уунаб' : 'Би хүйтэн сай ___'),
    )!
    expect(isAccepted(task, water ? 'УҺА' : 'Уухаб')).toBe(true)
    expect(isAccepted(task, water ? 'Уһан' : 'Уухам')).toBe(false)
    if (!water) expect(task.prompt).toContain('«-б»')
  }
})

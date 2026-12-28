import { expect, it } from 'vitest'
import { course } from '../data/course'
import { completedWords } from '../data/courseUpdates'
import { readFavorites, saveFavorites } from '../lib/favorites'
import { useProgress } from './progressStore'

it('переносит статистику, избранное и изученные слова без повторного начисления', async () => {
  expect(course.vocab.has('ubgen_aba')).toBe(false)
  expect(course.vocab.get('khugshen_aba')?.bxr).toBe('Хүгшэн аба')
  const result = { lessonId: 'u4l1', score: 100, accuracy: 100, xp: 20, completedAt: 123 }
  expect(completedWords(result)).toContain('khugshen_aba')
  const old = { seen: 5, errors: 2, lastErrorAt: 10, schedule: { step: 3, at: 100 } }
  const recent = { seen: 6, errors: 1, lastErrorAt: 5, schedule: { step: 4, at: 120 } }
  const material = { version: 'abc', words: ['ubgen_aba', 'khugshen_aba'] }
  useProgress.setState({
    xp: 20,
    lessons: { u4l1: { ...result, material } },
    wordStats: { ubgen_aba: old, khugshen_aba: recent },
  })
  saveFavorites(new Set(['ubgen_aba']))
  await useProgress.persist.rehydrate()
  const state = useProgress.getState()
  expect(state.xp).toBe(20)
  expect(state.lessons.u4l1.material?.words).toEqual(['khugshen_aba'])
  expect(state.wordStats).toEqual({ khugshen_aba: { ...old, seen: 6, schedule: recent.schedule } })
  expect(readFavorites()).toEqual(new Set(['khugshen_aba']))
  state.clearLocal()
})

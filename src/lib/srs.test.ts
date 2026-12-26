import { answerWord, dueDay, wordLevel } from './wordSchedule'
import { emptySnapshot, mergeProgress } from './progress'

import { describe, expect, it } from 'vitest'
import { knownWordCount, pickReviewWords, weakWordCount, type WordStat } from './srs'

const stat = (errors: number, seen = 1, lastErrorAt = 0): WordStat => ({
  errors,
  seen,
  lastErrorAt,
})

describe('pickReviewWords', () => {
  it('ставит слова с ошибками вперёд, по убыванию ошибок', () => {
    const words = pickReviewWords(
      {
        ger: stat(5),
        sai: stat(1),
        nom: stat(3),
      },
      3,
    )
    expect(words.map((w) => w.id)).toEqual(['ger', 'nom', 'sai'])
  })

  it('игнорирует неизвестные id', () => {
    const words = pickReviewWords({ 'не-существует': stat(9) }, 5)
    expect(words.every((w) => w.id !== 'не-существует')).toBe(true)
  })

  it('не добавляет незнакомые слова и соблюдает лимит', () => {
    expect(pickReviewWords({})).toEqual([])
    expect(pickReviewWords({ ger: stat(1) }).map((w) => w.id)).toEqual(['ger'])
    expect(pickReviewWords({ ger: stat(1), nom: stat(0) }, 1)).toHaveLength(1)
  })

  it('не дублирует слова в наборе', () => {
    const words = pickReviewWords({ ger: stat(3) }, 12)
    const ids = words.map((w) => w.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('счётчики', () => {
  it('считает изученные и слабые слова', () => {
    const stats = { ger: stat(0), sai: stat(2), nom: stat(0, 3) }
    expect(knownWordCount(stats)).toBe(3)
    expect(weakWordCount(stats)).toBe(1)
  })

  it('на пустой статистике возвращает нули', () => {
    expect(knownWordCount({})).toBe(0)
    expect(weakWordCount({})).toBe(0)
  })
})

describe('интервальное повторение', () => {
  it('учитывает только созревшие проверки, включая переход года', () => {
    let word = answerWord(undefined, true, new Date('2026-12-26T23:55').getTime())
    expect(wordLevel(word)).toBe('Новое')
    for (const day of ['2026-12-27', '2026-12-30', '2027-01-06', '2027-01-20', '2027-02-19', '2027-03-21']) {
      expect(dueDay(word)).toBe(day)
      expect(pickReviewWords({ ger: word }, 10, day)).toHaveLength(1)
      const at = new Date(day + 'T10:00').getTime()
      word = answerWord(word, true, at)
      expect(pickReviewWords({ ger: word }, 10, day)).toHaveLength(0)
      expect(answerWord(word, true, at + 1).schedule).toEqual(word.schedule)
    }
    expect(wordLevel(word)).toBe('Освоено')
  })
  it('после ошибки назначает завтра и позволяет выйти из слабых, сохраняя историю', () => {
    const now = new Date('2026-12-26T12:00').getTime()
    const missed = answerWord(answerWord(stat(0, 8), false, now), true, now + 1)
    expect(weakWordCount({ ger: missed })).toBe(1)
    expect(dueDay(missed)).toBe('2026-12-27')
    const fixed = answerWord(missed, true, now + 86400000)
    expect(fixed.errors).toBe(1)
    expect(weakWordCount({ ger: fixed })).toBe(0)
    const a = { ...emptySnapshot(), wordStats: { ger: missed } }
    const b = { ...emptySnapshot(), wordStats: { ger: fixed } }
    for (const merged of [mergeProgress(a, b), mergeProgress(b, a)])
      expect(merged.wordStats.ger).toEqual(fixed)
  })
})

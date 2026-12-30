import { describe, expect, it } from 'vitest'
import { buildExamples, change, clock, due, examples, nextLesson, view, type Report, type Settings } from './bot.ts'
import content from '../../../src/data/content.json'

const settings: Settings = {
  chat_id: 123, zone: 'Asia/Irkutsk', send_time: '19:00:00',
  reminder: false, daily_word: false, weekly: false, achievements: false,
}
const report: Report = {
  done: ['intro1','intro2','u1l1'], streak: 3, total: 45, goal: false,
  perfect: 1, known: 30, weak: 5, overallAccuracy: 83,
  lessons: 2, words: 7, accuracy: 86, xp: 30,
}
const sunday = new Date('2026-12-27T11:00:00Z')
const bot = 'https://t.me/example_bot'
describe('Telegram bot', () => {
  it('ведёт к первому непройденному уроку', () => {
    const screen = view('start', settings, report, bot, bot)
    expect(screen.rows[0][0].url).toBe(bot+'?startapp=lesson_intro3')
    expect(screen.rows.flat().map(b=>b.text)).toEqual(expect.arrayContaining(['Начать обучение','О курсе','Настройки']))
    expect(view('start', settings, report,bot,'').rows[0][0].web_app?.url).toContain('?startapp=lesson_intro3')
  })
  it('после завершения курса предлагает повторение', () => {
    const done = content.units.flatMap(u=>u.lessons.map(l=>l.id))
    expect(nextLesson(done)).toBeUndefined()
    expect(view('start',settings,{...report,done},bot,bot).rows[0][0].url).toBe(bot+'?startapp=review')
  })
  it('подписки добровольные и учитывают местное время', () => {
    expect(due(settings, report, sunday)).toEqual([])
    const all = {...settings, reminder:true, weekly:true, achievements:true, daily_word:true}
    expect(due(all,report,sunday)).toEqual(['reminder','daily_word','weekly','achievements'])
    expect(due({...all,zone:'Europe/Moscow'},report,sunday)).toEqual([])
    expect(due(all,{...report,goal:true},sunday)).not.toContain('reminder')
    expect(due(all,report,new Date(+sunday+15*60000))).toEqual([])
    expect(due(all,report,new Date(+sunday+86400000))).not.toContain('weekly')
    expect(due({...all,...change('stop')},report,sunday)).toEqual([])
    expect(clock('Asia/Irkutsk',new Date('2026-12-27T16:00:00Z')).date).toBe('2026-12-28')
  })
  it('проверяет значения кнопок', () => {
    expect(change('set:weekly:1')).toEqual({weekly:true})
    expect(change('set:chat_id:1')).toBeUndefined()
    expect(change('time:19:45')).toEqual({send_time:'19:45'})
    expect(change('time:26:45')).toBeUndefined()
    expect(change('zone:Europe/Moscow')).toEqual({zone:'Europe/Moscow'})
    expect(change('zone:unknown')).toBeUndefined()
  })
  it('показывает слово дня без флага проверки и скрывает пару, если проверяется любая её часть', () => {
    const word = { id: 'ger', bxr: 'Гэр', ru: 'Дом' }
    const example = { id: 'u1s1', bxr: 'Энэ гэр.', ru: 'Это дом.' }
    expect(buildExamples({ vocab: [word], sentences: [example] })).toHaveLength(1)
    expect(buildExamples({ vocab: [{ ...word, needsReview: false }], sentences: [example] })).toHaveLength(1)
    expect(buildExamples({ vocab: [{ ...word, needsReview: true }], sentences: [example] })).toEqual([])
    expect(buildExamples({ vocab: [word], sentences: [{ ...example, needsReview: true }] })).toEqual([])
  })
  it('прикладывает пример из курса и кнопку урока', () => {
    expect(examples.length).toBeGreaterThanOrEqual(7)
    const word = view('word',settings,report,bot,bot,sunday)
    expect(word.text).toContain(' — ')
    expect(word.rows[0][0].url).toContain('?startapp=lesson_')
  })
  it('разделяет общие показатели и неделю до первого импорта ответов', () => {
    const r = {...report, done:Array(9).fill('x'), total:158, xp:158, known:80, words:80,
      lessons:9, overallAccuracy:null, accuracy:null}
    const screen = view('report',settings,r,bot,bot)
    expect(screen.text).toContain('Уровень 2 · 158 XP')
    const totalLessons = content.units.flatMap((unit) => unit.lessons).length
    expect(screen.text).toContain('Уроков пройдено — 9 из ' + totalLessons)
    expect(screen.text).toContain('Опыт — 158 XP')
    expect(screen.text).toContain('синхронизируйте')
    expect(screen.text).not.toContain('0%')
    expect(screen.text).not.toContain('— —')
    expect(screen.rows[0][0].url).toBe(bot)
    expect(view('weekly',settings,r,bot,bot)).toEqual(screen)
  })
  it('показывает прогресс и даёт выбрать получателя при публикации', () => {
    const screen = view('report',settings,report,bot,bot)
    expect(screen.text).toContain('86%')
    expect(screen.text).toContain('Опыт — 30 XP')
    expect(screen.text).toContain('Уровень 1 · 45 XP')
    expect(screen.text).toContain('Точность — 83%')
    expect(screen.text).toContain('Слов изучено — 30')
    expect(screen.text).toContain('Новых слов — 7')
    expect(screen.rows[1][0].url).toContain('https://t.me/share/url?')
  })
})

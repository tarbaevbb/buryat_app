import content from '../../../src/data/content.json' with { type: 'json' }

export const pages = 'https://tarbaevbb.github.io/buryat_app/'
const lessons = content.units.flatMap<{ id: string; vocabIds: string[] }>((u) =>
  u.lessons
)
export const zones = [
  'Europe/Kaliningrad',
  'Europe/Moscow',
  'Europe/Samara',
  'Asia/Yekaterinburg',
  'Asia/Omsk',
  'Asia/Krasnoyarsk',
  'Asia/Irkutsk',
  'Asia/Yakutsk',
  'Asia/Vladivostok',
  'Asia/Magadan',
  'Asia/Kamchatka',
  'UTC',
]
export const cities = [
  'Калининград',
  'Москва',
  'Самара',
  'Екатеринбург',
  'Омск',
  'Красноярск',
  'Улан-Удэ',
  'Якутск',
  'Владивосток',
  'Магадан',
  'Камчатка',
  'UTC',
]
export const options = {
  reminder: 'Напоминание',
  daily_word: 'Слово дня',
  weekly: 'Итоги недели',
  achievements: 'Достижения',
}
export type Option = keyof typeof options
export type Settings = Record<Option, boolean> & {
  chat_id: number
  zone: string
  send_time: string
}
export type Report = {
  done: string[]
  perfect: number
  known: number
  weak: number
  overallAccuracy: number | null
  streak: number
  total: number
  goal: boolean
  lessons: number
  words: number
  accuracy: number | null
  xp: number
}
export type Button = {
  text: string
  callback_data?: string
  url?: string
  web_app?: { url: string }
}
export type View = { text: string; rows: Button[][] }
export const action = (text: string, callback_data: string): Button => ({
  text,
  callback_data,
})
const back = [action('‹ Меню', 'start')]
const settings = [action('Настройки', 'settings')]

export function clock(zone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now)
  const [date, time] = parts.split(' ')
  return { date, time, day: Math.floor(Date.parse(date + 'T00:00:00Z') / 86400000) }
}

export function nextLesson(done: string[]) {
  return lessons.find((l) => !done.includes(l.id))?.id
}

// В проверенном курсе поле needsReview может отсутствовать во всех записях JSON.
type CourseEntry = { id: string; bxr: string; ru: string; needsReview?: boolean }

const dailyPairs = [
  ['гэр', 'u1s1'],
  ['морин', 'u1s2'],
  ['сагаан', 'u1s4'],
  ['модон', 'u1s5'],
  ['уһан', 'u1s6'],
  ['гурбан', 'u2_twenty_three'],
  ['дүшэн', 'u2s2'],
  ['багша', 'u4s6'],
  ['сай', 'u5s1'],
  ['мяһан', 'u5s6'],
]

export function buildExamples(
  course: { vocab: CourseEntry[]; sentences: CourseEntry[] },
) {
  return dailyPairs.flatMap(([term, id]) => {
    const v = course.vocab.find((v) => v.bxr.toLowerCase() === term && !v.needsReview)
    const s = course.sentences.find((s) => s.id === id && !s.needsReview)
    const l = v && lessons.find((l) => l.vocabIds.includes(v.id))
    if (!v?.ru || !s?.ru || !l || !s.bxr.toLowerCase().includes(term)) return []
    return [{ text: `Слово дня\n\n${v.bxr} — ${v.ru}\n\n${s.bxr}\n${s.ru}`, id: l.id }]
  })
}

export const examples = buildExamples(content)

export function milestone(r: Report) {
  const n = r.done.length
  if (!n) return 0
  return [lessons.length, 20, 10, 5, 1].find((x) => x <= n) ?? 0
}

export function due(s: Settings, r: Report, now: Date): Option[] {
  const { time, day } = clock(s.zone, now)
  const delta = (Date.parse('2000-01-01T' + time + ':00Z') -
    Date.parse('2000-01-01T' + s.send_time.slice(0, 5) + ':00Z')) / 60000
  if (delta < 0 || delta >= 15) return []
  const result: Option[] = []
  if (s.reminder && !r.goal) result.push('reminder')
  if (s.daily_word) result.push('daily_word')
  if (s.weekly && new Date(day * 86400000).getUTCDay() === 0) result.push('weekly')
  if (s.achievements && milestone(r)) result.push('achievements')
  return result
}

export function change(command: string): Partial<Settings> | undefined {
  if (command === 'stop') {
    return { reminder: false, daily_word: false, weekly: false, achievements: false }
  }
  const [op, key, value] = command.split(':')
  if (op === 'set' && Object.hasOwn(options, key) && ['0', '1'].includes(value)) {
    return { [key]: value === '1' }
  }
  if (op === 'zone' && zones.includes(key)) return { zone: key }
  if (op === 'time' && /^([01]\d|2[0-3])$/.test(key) && /^(00|15|30|45)$/.test(value)) {
    return { send_time: key + ':' + value }
  }
}

export function view(
  command: string,
  s: Settings,
  r: Report,
  botLink: string,
  appLink: string,
  now = new Date(),
): View {
  const next = nextLesson(r.done)
  const launch = (text: string, id?: string): Button => {
    const param = id ? 'lesson_' + id : 'review'
    return appLink
      ? { text, url: appLink + '?startapp=' + param }
      : { text, web_app: { url: pages + '?startapp=' + param } }
  }
  const study = launch(next ? 'Начать обучение' : 'Перейти к повторению', next)
  const summary =
    `Буряад хэлэн · Уроков пройдено — ${r.done.length} из ${lessons.length}. У меня ${r.total} XP и серия ${r.streak} дн.`
  const share = {
    text: 'Поделиться результатом',
    url: 'https://t.me/share/url?url=' + encodeURIComponent(botLink) + '&text=' +
      encodeURIComponent(summary),
  }
  switch (command) {
    case 'about':
      return {
        text:
          `Буряад хэлэн\n\nБурятский с нуля в коротких уроках. В курсе ${content.units.length} разделов и ${lessons.length} уроков. Учитесь знакомиться, говорить о семье и заказывать еду. За занятия начисляются XP.\n\nОткройте приложение, чтобы сохранить прогресс в Telegram.`,
        rows: [[study], back],
      }
    case 'reminder':
      return {
        text: 'Мэндээ! Сегодня ещё можно позаниматься. Продолжим?',
        rows: [[study], settings],
      }
    case 'word':
    case 'daily_word': {
      const example = examples[clock(s.zone, now).day % examples.length]
      if (!example) return { text: 'Сегодня нет доступного примера.', rows: [back] }
      return { text: example.text, rows: [[launch('Открыть урок', example.id)], back] }
    }
    case 'report':
    case 'weekly': {
      const accuracy = (value: number | null) =>
        value == null ? 'пока нет данных' : value + '%'
      const lines = [
        '📊 Общий прогресс',
        `Уровень ${Math.floor(r.total / 100) + 1} · ${r.total} XP`,
        `Уроков пройдено — ${r.done.length} из ${lessons.length}`,
        `Идеальных уроков — ${r.perfect}`,
        `Слов изучено — ${r.known}`,
        `Слабых слов — ${r.weak}`,
        `Точность — ${accuracy(r.overallAccuracy)}`,
        `Серия дней — ${r.streak}`,
        '',
        '📅 За последние 7 дней, включая сегодня',
        `Опыт — ${r.xp} XP`,
        `Прохождений уроков — ${r.lessons}`,
        `Новых слов — ${r.words}`,
        `Точность — ${accuracy(r.accuracy)}`,
      ]
      if (r.overallAccuracy == null && r.done.length) {
        lines.push(
          '',
          'Для общей точности откройте обновлённое приложение и синхронизируйте прогресс.',
        )
      } else if (r.accuracy == null) {
        lines.push(
          '',
          'Точность за неделю появится после новых заданий. У старых ответов нет даты.',
        )
      }
      return {
        text: lines.join('\n'),
        rows: [
          [
            r.overallAccuracy == null && r.done.length && appLink
              ? { text: 'Открыть приложение', url: appLink }
              : study,
          ],
          [share],
          [action('Обновить итоги', 'report')],
          back,
        ],
      }
    }
    case 'achievements':
      return {
        text:
          (milestone(r)
            ? `🏆 Пройден рубеж в ${milestone(r)} ур.!\n\n`
            : 'Первое достижение ждёт после первого урока.\n\n') + summary,
        rows: [[share], [study], back],
      }
    case 'zones':
      return {
        text: 'Выберите часовой пояс по городу.',
        rows: [
          ...Array.from(
            { length: 6 },
            (_, i) =>
              zones.slice(i * 2, i * 2 + 2).map((z, j) =>
                action(cities[i * 2 + j], 'zone:' + z)
              ),
          ),
          settings,
        ],
      }
    case 'times':
      return {
        text: 'Выберите час по местному времени.',
        rows: [
          ...Array.from({ length: 6 }, (_, i) =>
            Array.from({ length: 4 }, (_, j) => {
              const h = String(i * 4 + j).padStart(2, '0')
              return action(h, 'hour:' + h)
            })),
          settings,
        ],
      }
    case 'stop':
    case 'settings':
      return {
        text: (command === 'stop' ? 'Все уведомления выключены.\n\n' : '') +
          `Настройки уведомлений\n\nВремя отправки — ${s.send_time.slice(0, 5)}, ${
            cities[zones.indexOf(s.zone)]
          }.\nНапоминание пропускается, если сегодня уже получены XP. Итоги приходят по воскресеньям. Достижения — при новом рубеже по числу уроков.\n\nНажмите на подписку, чтобы изменить её.`,
        rows: [
          ...Object.entries(options).map(([key, label]) => {
            const enabled = s[key as Option]
            return [
              action(
                (enabled ? '✅ ' : '○ ') + label,
                'set:' + key + ':' + (enabled ? '0' : '1'),
              ),
            ]
          }),
          [action('Время', 'times'), action('Часовой пояс', 'zones')],
          [action('Выключить всё', 'stop')],
          back,
        ],
      }
    default:
      if (/^hour:([01]\d|2[0-3])$/.test(command)) {
        const h = command.slice(5)
        return {
          text: 'Выберите минуты.',
          rows: [
            ['00', '15', '30', '45'].map((m) =>
              action(h + ':' + m, 'time:' + h + ':' + m)
            ),
            settings,
          ],
        }
      }
      return {
        text:
          'Мэндээ! 👋\n\nДобро пожаловать в «Буряад хэлэн». Начните с приветствий или продолжите с первого непройденного урока.',
        rows: [[study], [action('О курсе', 'about'), action('Настройки', 'settings')], [
          action('Слово дня', 'word'),
          action('Мои итоги', 'report'),
        ], [action('Достижения', 'achievements')]],
      }
  }
}

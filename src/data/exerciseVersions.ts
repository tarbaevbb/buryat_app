import { hashString } from '../lib/rng'
import type { Exercise, GrammarLesson, Workshop } from './types'
import revisions from './lessonRevisions.json'

// Номер повышаем только при содержательном обновлении урока.
// Для диалогов ключом служит ID основной реплики, а не её позиция в редакторе.
interface Revision {
  version: number
  tasks: string[]
}

export const exerciseVersions: Partial<Record<string, Revision>> = revisions

export function revisionTaskKey(task: Exercise) {
  return task.kind === 'select' && task.context ? 'scene:' + task.vocabId : task.id
}

export type PracticeSet = GrammarLesson | Workshop

// Тот же порядок и учебные цели, что в 4c08d52. Переносим только известные версии.
const previousVersions = new Map<number, number>([
  [1778170577, 451508026], // Знакомство
  [1531164501, 2246602152], // Первые слова и буквы
  [610301432, 3863838642], // Числа и время
  [1880337921, 3644000329], // О себе
  [2068880211, 2072084458], // Семья
  [2487035368, 2356856120], // За столом
  [3357691818, 1978235821], // С вокзала в город
  [1438793671, 2918288003], // Гласные звуки
  [4200714573, 3298312692], // Гармония гласных
  [2235004267, 1636355777], // Строение слова
  [282177017, 1702172526], // Порядок слов
  [860162363, 1327986862], // Личные местоимения
  [3569329962, 2619901511], // Личные частицы
  [3626285312, 2467727833], // Вопросительные частицы
  [3305752746, 2958741815], // Притяжательность
  [2026425311, 3707322793], // Неустойчивое «н»
  [78080633, 392698457], // Именительный падеж
  [408151926, 1128949498], // Родительный падеж
  [4291939336, 589978428], // Дательно-местный падеж
  [3081335673, 1720712770], // Винительный падеж
  [22615752, 3635372156], // Орудный падеж
  [2213383118, 3938032839], // Совместный падеж
  [2198946872, 1748618013], // Исходный падеж
  [4211238117, 1844240871], // Числительные
  [3929955641, 3323352903], // Множественное число
  [2737773511, 439096597], // Глаголы
  [3980265072, 760111764], // Отрицание
  [4234389666, 3822966471], // Послелоги
])

export function practiceVersion(item: PracticeSet) {
  // Редактура пояснений не меняет то, как ученик выполнил задание.
  return hashString(JSON.stringify(item.tasks.map(({ kind, prompt, options, answers }) =>
    [kind, prompt, options, answers],
  )))
}

export function acceptsPracticeVersion(item: PracticeSet, saved: number) {
  const version = practiceVersion(item)
  return saved === version ||
    saved === previousVersions.get(version) ||
    saved === hashString(JSON.stringify(item.tasks))
}

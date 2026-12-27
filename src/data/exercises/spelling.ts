import { shuffle } from '../../lib/rng'
import type { Exercise, Lesson, SelectExercise, VocabItem } from '../types'

// В пропуске может быть одна или две буквы. Ширина пропуска не выдаёт долготу.
const groups = [
  ['һ', 'х', 'с'],
  ['ү', 'үү', 'у', 'уу'],
  ['ой', 'уй', 'үй'],
  ['о', 'оо', 'өө'],
  ['а', 'аа', 'ай'],
  ['э', 'ээ', 'эй'],
]

const letters = groups.flat().sort((a, b) => b.length - a.length)
const pattern = new RegExp('(' + letters.join('|') + ')', 'gi')

export function spellingMasks(text: string) {
  const parts = text.split(pattern)
  const masks = new Map<string, string>()
  // Выбираем целое сочетание. При повторе берём последнюю позицию, как в «боро».
  for (let i = 1; i < parts.length; i += 2) {
    const mask = [...parts]
    mask[i] = '___'
    masks.set(parts[i].toLowerCase(), mask.join(''))
  }
  return masks
}

export function practiceSpelling(
  lesson: Lesson,
  tasks: Exercise[],
  vocab: VocabItem[],
  rng: () => number,
): Exercise[] {
  if (!lesson.spelling || (lesson.exerciseKinds && !lesson.exerciseKinds.includes('select'))) return tasks
  const result = [...tasks]
  for (const [id, answer] of Object.entries(lesson.spelling)) {
    const word = vocab.find((v) => v.id === id)
    const choices = groups.find((g) => g.includes(answer))
    const mask = word && spellingMasks(word.bxr).get(answer)
    if (!word || !choices || !mask) continue
    // Восстанавливаем регистр исходного слова, в том числе в «Үүлэн» с долгим Үү.
    const capital = mask.startsWith('___') && word.bxr[0] === word.bxr[0].toUpperCase()
    const fragment = (value: string) => capital ? value[0].toUpperCase() + value.slice(1) : value
    const task: SelectExercise = {
      kind: 'select',
      id: 'spell:' + id,
      vocabId: id,
      promptLang: 'ru',
      prompt: word.ru,
      spelling: { mask, full: word.bxr },
      answer: fragment(answer),
      options: shuffle(choices.map(fragment), rng),
    }
    // Сохраняем интервал повторения. Для уже знакомых слов оставляем проверку в конце.
    const index = result.findIndex((t) => t.id === 'reverse:' + id)
    if (index >= 0) result[index] = task
    else result.push(task)
  }
  return result
}

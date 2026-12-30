export function normalize(input: string): string {
  return input
    .toLowerCase()
    .replace(/[!?.,:;"'«»()\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Возвращает написание из ключа, чтобы его можно было показать в разборе. */
export function matchAnswer(input: string, answers: readonly string[]) {
  const value = normalize(input)
  return value ? answers.find((answer) => normalize(answer) === value) : undefined
}

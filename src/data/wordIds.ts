// В облаке сохраняем единый ключ для старых и новых версий приложения.
export const oldGrandpaId = 'ubgen_aba'
export const grandpaId = 'khugshen_aba'

export function currentWordId(id: string) {
  return id === oldGrandpaId ? grandpaId : id
}

export function storedWordId(id: string) {
  return id === grandpaId ? oldGrandpaId : id
}

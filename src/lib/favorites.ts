import { currentWordId } from '../data/wordIds'
import { account } from './accountStorage'

// Эта закладка принадлежит только текущему профилю на этом устройстве.
const key = account.progress + ':favorites'

export function readFavorites(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(stored)) return new Set(stored.filter((id) => typeof id === 'string').map(currentWordId))
  } catch {
    // В старом WebView доступ к хранилищу может быть запрещён.
  }
  return new Set()
}

export function saveFavorites(ids: Set<string>): boolean {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
    return true
  } catch {
    return false
  }
}

export function clearFavorites() {
  try {
    localStorage.removeItem(key)
  } catch {
    // Не мешаем сбрасывать основной прогресс.
  }
}

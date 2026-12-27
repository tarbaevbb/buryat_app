import type { Scene } from './types'

export function sceneFlags(scene: Scene): boolean[] {
  return scene.correct ?? scene.choices.map((_, index) => index < (scene.acceptedCount ?? 1))
}

export function sceneAnswers(scene: Scene): string[] {
  const flags = sceneFlags(scene)
  return scene.choices.filter((_, index) => flags[index])
}

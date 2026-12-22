import type { Progress } from './engine/mission'

export type Save = { progress: Progress; best: number; zoom: number }
const KEY = 'quai-neuf:v1'

export function load(): Partial<Save> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
  } catch {
    return {}
  }
}

export function store(save: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save))
  } catch {
    // Stockage bloqué par le navigateur : la partie continue, sans sauvegarde.
  }
}

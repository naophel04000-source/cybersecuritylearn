import type { Progress } from './engine/mission'

export type Save = { mission: string; progress: Progress; best: Record<string, number>; zoom: number }
const KEY = 'quai-neuf:v1'

export function load(): Partial<Save> {
  try {
    const save = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}
    // Première version : un seul score, celui de la mission 1.
    if (typeof save.best === 'number') save.best = save.best > 0 ? { 'premier-jour': save.best } : {}
    return save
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

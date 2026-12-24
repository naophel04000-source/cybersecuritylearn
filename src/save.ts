import type { Machine } from './engine/machine'
import type { Progress } from './engine/mission'
import type { Daily } from './missions/quotidien'
import type { Pins } from './ui/desktop/Board'

export type Save = { mission: string; progress: Progress; best: Record<string, number>; zoom: number; pins: Pins; /** Démonstrations déjà vues. */ demos: string[]; daily?: Daily }
const KEY = 'quai-neuf:v1'
/** À part : un disque trop gros pour le navigateur ne doit pas emporter les XP avec lui. */
const DISKS = 'quai-neuf:postes'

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

/** Les ordinateurs de la partie `seed`, avec leurs fichiers. */
export function loadMachines(seed: number): Record<string, Machine> {
  try {
    // Sans prototype : un fichier nommé « __proto__ » reste un simple fichier.
    const save = JSON.parse(localStorage.getItem(DISKS) ?? '{}', (key, value) => (key === 'entries' && value ? Object.assign(Object.create(null), value) : value))
    return save?.seed === seed && Object.values(save.machines).every((m) => (m as Machine).root.type === 'dir') ? save.machines : {}
  } catch {
    return {}
  }
}

export function storeMachines(seed: number, machines: Record<string, Machine>) {
  try {
    localStorage.setItem(DISKS, JSON.stringify({ seed, machines }))
  } catch {
    // Disque trop gros ou stockage bloqué : les fichiers durent jusqu'à la fermeture de la page.
  }
}

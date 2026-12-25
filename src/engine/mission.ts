import type { Demo } from '../missions/demo'
import type { Machine } from './machine'
import type { Network } from './network'
import type { Mark } from './terminal'

/** `plan` : adresses affichées sur le plan quand il n'est plus à jour. */
export type World = { net: Network; self: string; plan?: Record<string, string> }
export type Answer =
  | { kind: 'label'; device: string; value: string }
  | { kind: 'select'; devices: string[] }
  | { kind: 'ping'; to: string; ok: boolean }
  | { kind: 'port'; to: string; port: number; ok: boolean }
  | { kind: 'choice'; value: string }
  | { kind: 'look'; device: string }
  | { kind: 'web'; flag: 'open' | 'caught' }
  | { kind: 'output'; lines: string[] }
  | { kind: 'disk'; server: Machine }
  | { kind: 'case'; links: Record<string, string> }
  | { kind: 'text'; value: string }
  | Run
/** Une commande vient de tourner, ou un fichier d'être enregistré (`cmd` vide). `machine` : celle qui a répondu, même par ssh. */
export type Run = { kind: 'run'; cmd: string; lines: string[]; machine: Machine }
/** Un geste de la solution : une ligne tapée, ou un fichier modifié dans nano. */
export type Move = string | { path: string; edit: (text: string) => string }

export type Step = {
  say: string
  /** Qui parle. Par défaut, Inès. */
  who?: string
  goal: string
  /** Du coup de pouce à la solution expliquée. */
  hints: [string, string, string]
  expects: Answer['kind']
  /** Appareil dont l'adresse est à noter sur le plan. */
  target?: string
  mark?: Mark
  /** Appareils cliquables. `single` : un clic suffit pour répondre. */
  choices?: string[]
  single?: boolean
  /** Réponses proposées sous la consigne (expects: 'choice'). */
  options?: string[]
  /** Appareil à aller voir de près (expects: 'look'). */
  visit?: string
  /** Fiche du ticket : étiquette relevée, contenu d'un paquet. Première ligne : les titres. */
  table?: (world: World) => string[][]
  /** Enquête : un document dont chaque détail attend une preuve (expects: 'case'). */
  board?: Board
  /** Ordinateur où l'étape se joue, et ceux qu'elle interdit avec la raison. */
  seat?: string
  off?: Record<string, string>
  /** Affiche la jauge de bruit. */
  noisy?: boolean
  /** Coût d'une réponse fausse, pour les formats sans guidage. */
  miss?: number
  /** Bouton d'une étape « disk ». */
  action?: string
  /** Renvoie null si c'est juste, sinon ce qui cloche. Une chaîne vide : rien à dire, le joueur explore. */
  check: (answer: Answer, world: World) => string | null
  solution?: (world: World) => Answer
  /** Ce qu'il faut taper pour réussir. Les tests le jouent vraiment, à la place de `solution`. */
  solve?: (world: World) => Move[]
}

export type Clue = { id: string; text: string }
export type Board = { head: [string, (string | Clue)[]][]; body: (string | Clue)[][] }

export type Mission = {
  id: string
  title: string
  xp: number
  /** Jouable sans avoir réussi la mission précédente. */
  open?: boolean
  /** Le disque du serveur compte dès le début : site attaqué, pare-feu, journaux. */
  server?: boolean
  /** Défi de fin de chapitre : plusieurs problèmes, moins de guidage. */
  boss?: boolean
  /** Prépare le disque d'un ordinateur à sa création. */
  setup?: (machine: Machine, world: World) => void
  demos?: Demo[]
  /** Le monde peut changer selon l'étape atteinte (panne réparée, intrus isolé). */
  build: (seed: number, step: number) => World
  steps: Step[]
  recap: { term: string; text: string }[]
  /** Commande à refaire pour de vrai, sur une VM Ubuntu ou à l'endroit nommé par `lab`. */
  practice: string
  lab?: string
}

export const HINT_COST = [5, 10, 15] as const

export type Progress = { seed: number; step: number; hints: number; spent: number }
export const start = (seed: number): Progress => ({ seed, step: 0, hints: 0, spent: 0 })

export const isDone = (m: Mission, p: Progress) => p.step >= m.steps.length
export const reward = (m: Mission, p: Progress) => Math.max(Math.round(m.xp * 0.4), m.xp - p.spent)

export const takeHint = (p: Progress): Progress =>
  p.hints >= 3 ? p : { ...p, hints: p.hints + 1, spent: p.spent + HINT_COST[p.hints as 0 | 1 | 2] }

export function submit(m: Mission, p: Progress, world: World, answer: Answer): { progress: Progress; error: string | null } {
  const step = m.steps[p.step]
  if (!step || step.expects !== answer.kind) return { progress: p, error: null }
  const error = step.check(answer, world)
  if (error === '') return { progress: p, error: null }
  if (error) return step.miss ? { progress: { ...p, spent: p.spent + step.miss }, error: `${error} (−${step.miss} XP)` } : { progress: p, error }
  return { progress: { ...p, step: p.step + 1, hints: 0 }, error }
}

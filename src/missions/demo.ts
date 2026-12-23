import type { Pins } from '../ui/desktop/Board'
import type { Page } from '../ui/desktop/Browser'
import type { Entry } from '../ui/desktop/TerminalWindow'
import { request } from '../engine/http'
import type { Machine } from '../engine/machine'
import type { Board, World } from '../engine/mission'
import { shell } from '../engine/shell'
import type { Route } from '../engine/network'

/** Un geste d'Inès, et la seule phrase qui l'explique. Tout est vraiment exécuté : rien n'est une image. */
export type Beat = {
  say: string
  /** Commande tapée lettre par lettre dans le terminal. */
  cmd?: string
  /** Page ouverte : une adresse du web du jeu, ou une page écrite pour l'exemple. */
  visit?: string | { url: string; html: string }
  /** Texte tapé dans le premier champ de la page. */
  fill?: string
  /** Bout exact de l'écran à lire, dans le terminal ou, sinon, dans la page. */
  mark?: string
  /** Appareil à regarder sur le plan, et ceux dont l'adresse n'est pas encore trouvée. */
  spot?: string
  hidden?: string[]
  table?: string[][]
  pins?: Pins
  /** Fichier ouvert dans nano, avec son contenu une fois modifié. */
  edit?: { path: string; content?: string }
  /** Fenêtre à mettre devant. Par défaut, celle où le geste a lieu. */
  front?: 'terminal' | 'browser' | 'board' | 'plan'
}

export type Demo = {
  /** Étape de la mission que cet exemple prépare. */
  step: number
  seat?: string
  board?: Board
  build: () => World
  setup?: (machine: Machine) => void
  beats: (world: World) => Beat[]
}

export type Frame = {
  world: World
  machine: Machine
  beat: Beat
  last: boolean
  /** Ce qu'affiche le terminal avant puis après la commande de ce geste. */
  before: Entry[]
  after: Entry[]
  page: Page | null
  pins: Pins
  trip: (Route & { to: string }) | null
}

/** Rejoue la démonstration jusqu'au geste `at`. Repartir de zéro rend « Retour » exact sans rien annuler. */
export function frame(demo: Demo, at: number): Frame {
  const world = demo.build()
  const machine = shell.create(world.net, demo.seat ?? world.self)
  demo.setup?.(machine)
  const beats = demo.beats(world)
  const f: Frame = { world, machine, beat: beats[at]!, last: at === beats.length - 1, before: [], after: [], page: null, pins: { cards: [], links: {} }, trip: null }
  for (const beat of beats.slice(0, at + 1)) {
    f.before = f.after
    f.trip = null
    if (beat.cmd) {
      const prompt = { text: shell.prompt(machine) + beat.cmd, prompt: true }
      const out = shell.execute(machine, world.net, beat.cmd)
      f.after = [...f.before, prompt, ...out.lines]
      f.trip = out.ping ?? null
    }
    if (typeof beat.visit === 'string') {
      const res = request(world.net, machine.device, beat.visit)
      f.page = { url: beat.visit, res }
    } else if (beat.visit) f.page = { url: beat.visit.url, res: { url: beat.visit.url, status: 200, html: beat.visit.html, ip: null, route: null } }
    if (beat.edit?.content) shell.writeFile(machine, beat.edit.path, beat.edit.content)
    if (beat.pins) f.pins = beat.pins
  }
  return f
}

export const frontOf = (b: Beat) => b.front ?? (b.edit ? `edit:${b.edit.path}` : b.cmd ? 'terminal' : b.visit ? 'browser' : null)

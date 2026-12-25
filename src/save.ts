import type { Machine } from './engine/machine'
import type { Progress } from './engine/mission'
import type { Daily } from './missions/quotidien'
import type { Pins } from './ui/desktop/Board'

export type Save = { mission: string; progress: Progress; best: Record<string, number>; zoom: number; /** Sons coupés. */ mute?: boolean; pins: Pins; /** Démonstrations déjà vues. */ demos: string[]; daily?: Daily }
const KEY = 'quai-neuf:v1'
/** À part : un disque trop gros pour le navigateur ne doit pas emporter les XP avec lui. */
const DISKS = 'quai-neuf:postes'

type Loose = Record<string, unknown>
const object = (v: unknown): Loose => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Loose) : {})
const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [])
const whole = (v: unknown) => Number.isInteger(v) && (v as number) >= 0
const only = <T>(v: unknown, keep: (x: unknown) => boolean) => Object.fromEntries(Object.entries(object(v)).filter(([, x]) => keep(x))) as Record<string, T>

/** Ne garde que ce qui a la bonne forme : une sauvegarde abîmée, ou un fichier bricolé, ne doit jamais empêcher le jeu de s'ouvrir. */
export function clean(input: unknown): Partial<Save> {
  const { mission, progress, best, zoom, mute, pins, demos, daily } = object(input)
  const p = object(progress)
  const board = object(pins)
  const d = object(daily)
  return {
    mission: typeof mission === 'string' ? mission : undefined,
    progress: [p.seed, p.step, p.hints, p.spent].every(whole) && (p.hints as number) <= 3 ? (p as Progress) : undefined,
    // Première version : un seul score, celui de la mission 1.
    best: typeof best === 'number' ? (best > 0 ? { 'premier-jour': best } : {}) : only<number>(best, (x) => Number.isFinite(x) && (x as number) > 0),
    zoom: typeof zoom === 'number' ? zoom : undefined,
    mute: mute === true,
    pins: { cards: (Array.isArray(board.cards) ? board.cards : []).filter((c) => typeof c?.key === 'string' && typeof c.title === 'string'), links: only<string>(board.links, (x) => typeof x === 'string') },
    demos: texts(demos),
    daily: typeof d.day === 'string' ? { day: d.day, picks: texts(d.picks), done: texts(d.done), last: only<string>(d.last, (x) => typeof x === 'string'), xp: Number.isFinite(d.xp) ? (d.xp as number) : 0 } : undefined,
  }
}

export function load(): Partial<Save> {
  try {
    return clean(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    return clean({})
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

/** Prévient quand le jeu, ouvert dans un autre onglet, vient d'enregistrer. */
export function onOther(then: (save: Partial<Save>) => void) {
  const listen = (e: StorageEvent) => { if (e.key === KEY && e.newValue) then(load()) }
  addEventListener('storage', listen)
  return () => removeEventListener('storage', listen)
}

/** Toute la partie dans un seul texte, à garder en fichier. */
export function pack(): string {
  const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') } catch { return null } }
  return JSON.stringify({ jeu: 'quai-neuf', date: new Date().toLocaleDateString('sv'), partie: read(KEY), postes: read(DISKS) })
}

export type Packed = { date: string; save: Partial<Save>; disks: unknown }
/** Relit un fichier de `pack`. Null : ce n'en est pas un. */
export function unpack(text: string): Packed | null {
  try {
    const { jeu, date, partie, postes } = object(JSON.parse(text))
    return jeu === 'quai-neuf' && partie ? { date: typeof date === 'string' ? date : '', save: clean(partie), disks: postes } : null
  } catch {
    return null
  }
}

/** Remplace la partie gardée par ce navigateur ; sans fichier, tout s'efface. */
export function replace(packed?: Packed) {
  try {
    localStorage.removeItem(DISKS)
    if (!packed) return localStorage.removeItem(KEY)
    localStorage.setItem(KEY, JSON.stringify(packed.save))
    if (packed.disks) localStorage.setItem(DISKS, JSON.stringify(packed.disks))
  } catch {
    // Stockage bloqué ou plein : la partie en cours reste celle qui s'affiche.
  }
}

/** Prévient quand le site propose une version du jeu plus récente que celle de cet onglet : resté ouvert, il garderait des erreurs déjà corrigées. */
export function onNewer(then: () => void) {
  // Ouvert depuis un fichier, le jeu n'a pas de site à interroger.
  if (!location.protocol.startsWith('http')) return
  const look = async () => {
    const sent = await fetch(location.href, { method: 'HEAD', cache: 'no-store' }).then((r) => r.ok && r.headers.get('last-modified')).catch(() => null)
    if (sent && Date.parse(sent) > Date.parse(document.lastModified) + 1000) then()
  }
  look()
  addEventListener('focus', look)
  return () => removeEventListener('focus', look)
}

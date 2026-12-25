import type { Machine, ShellOutput } from '../machine'
import type { Network } from '../network'
import type { Line } from '../terminal'
import { fail, messageOf, read, ShellError } from './files'

/** Ce qu'une commande reçoit. Une ligne sans `tone` va dans le tube ; `error` et `help` restent à l'écran. */
export type Context = {
  machine: Machine
  net: Network
  /** Utilisateur effectif : root derrière sudo. */
  user: string
  name: string
  args: string[]
  stdin: string[] | null
  /** Faux derrière un tube ou une redirection : ls y écrit un nom par ligne. */
  screen: boolean
  lines: Line[]
  result: ShellOutput
}
/** Renvoie son code de sortie. Sans valeur : 1 si une erreur est affichée, sinon 0. */
export type Run = (ctx: Context) => number | void

/** Mémoire d'un terminal ouvert, hors du contrat car inutile à sauvegarder. */
type Session = { code: number; previous?: string; /** Fichier ouvert avec sudo nano. */ asRoot?: string
  /** Question en attente : la prochaine ligne tapée est la réponse. */
  ask?: { label: string; secret: boolean; answer: (text: string, result: ShellOutput) => void }
  /** Machine pilotée par ssh, et comment on y est entré. */
  remote?: { machine: Machine; ip: string } }
const sessions = new WeakMap<Machine, Session>()
export function session(m: Machine): Session {
  let s = sessions.get(m)
  if (!s) sessions.set(m, (s = { code: 0 }))
  return s
}

/** Mauvais usage : le terminal ajoute l'exemple du manuel. */
export class UsageError extends ShellError {}
export const usage = (message: string): never => {
  throw new UsageError(message)
}

const OUTPUT_MAX = 4_000_000

export const toLines = (text: string) => (text ? text.replace(/\n$/, '').split('\n') : [])
export const toText = (lines: string[]) => lines.map((l) => `${l}\n`).join('')
export function print(ctx: Context, lines: string[]) {
  let size = ctx.lines.length
  for (const text of lines) {
    size += text.length + 1
    if (size > OUTPUT_MAX) fail('sortie trop longue')
    ctx.lines.push({ text })
  }
}
export const error = (ctx: Context, text: string) => void ctx.lines.push({ text, tone: 'error' })

export function options(ctx: Context, flags: string, valued = '') {
  const on = new Set<string>()
  const values = new Map<string, string>()
  const rest: string[] = []
  for (let i = 0; i < ctx.args.length; i++) {
    const arg = ctx.args[i]!
    if (arg === '--') {
      rest.push(...ctx.args.slice(i + 1))
      break
    }
    if (arg === '-' || !arg.startsWith('-')) {
      rest.push(arg)
      continue
    }
    if (arg.startsWith('--')) usage(`option non reconnue « ${arg} »`)
    for (let j = 1; j < arg.length; j++) {
      const flag = arg[j]!
      if (valued.includes(flag)) {
        values.set(flag, arg.slice(j + 1) || (ctx.args[++i] ?? usage(`l’option -${flag} attend une valeur`)))
        break
      }
      if (!flags.includes(flag)) usage(`option invalide -- « ${flag} »`)
      on.add(flag)
    }
  }
  return { on, values, rest }
}

/** Traite chaque fichier ; une erreur sur l'un n'arrête pas les suivants. */
export function each(ctx: Context, paths: string[], action: (path: string) => void, prefix = (path: string) => `${ctx.name}: ${path}`) {
  for (const path of paths) {
    try {
      action(path)
    } catch (e) {
      error(ctx, `${prefix(path)}: ${messageOf(e)}`)
    }
  }
}

/** Lignes des fichiers cités, sinon de ce qui arrive par le tube. */
export function inputs(ctx: Context, paths: string[]) {
  const found: { name: string; lines: string[] }[] = []
  if (!paths.length) return [{ name: '', lines: ctx.stdin ?? usage('il manque un fichier') }]
  each(ctx, paths, (p) => {
    found.push({ name: p, lines: p === '-' && ctx.stdin ? ctx.stdin : toLines(read(ctx.machine, ctx.user, p)) })
  })
  return found
}

/** Pose une question au joueur ; `then` reçoit la ligne suivante. */
export function ask(m: Machine, label: string, secret: boolean, then: (text: string, result: ShellOutput) => void) {
  session(m).ask = { label, secret, answer: then }
}

/** Une lettre de trop, oubliée, changée ou inversée. */
export function near(a: string, b: string): boolean {
  if (a.length > b.length) return near(b, a)
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return b.length - a.length > 1 ? false : a.length < b.length ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

import type { World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { accountsOf, readRoot } from '../engine/host'
import { toInt } from '../engine/network'
import { put } from './level'
import { ipOf, random, SELF } from './office'

/** De quoi écrire les journaux d'une mission : une nuit entière tient en quelques lignes. */
export const AUTH = '/var/log/auth.log'
export const WEB = '/var/log/nginx/access.log'

/** Un tirage propre à la partie : les adresses changent quand on rejoue, pas quand on recharge la page. */
export const dice = (w: World) => random(toInt(ipOf(w, SELF)) + toInt(ipOf(w, 'serveur')))
export const at = (h: number, m: number, s = 0) => h * 3600 + m * 60 + s
export const clock = (t: number) => [t / 3600, (t / 60) % 60, t % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')

/** Trois attaquants, dans des plages réservées à la documentation : aucune machine réelle n'est visée. */
export function foes(w: World) {
  const d = dice(w)
  return [`198.51.100.${d(20, 99)}`, `203.0.113.${d(100, 199)}`, `198.51.100.${d(120, 250)}`] as const
}
/** Un poste du bureau. */
export const inside = (w: World, n: number) => ipOf(w, SELF).replace(/\d+$/, String(n))

export type Shot = [at: number, text: string]
export const failed = (name: string, ip: string) => `sshd: Failed password for ${name} from ${ip} port`
export const entered = (name: string, ip: string, how = 'password') => `sshd: Accepted ${how} for ${name} from ${ip} port`
export const ran = (name: string, command: string) => `sudo:${name.padStart(9)} : TTY=pts/0 ; PWD=/home/${name} ; USER=root ; COMMAND=${command}`
/** `n` essais ratés, un toutes les deux secondes, sur ces comptes à tour de rôle. */
export const burst = (ip: string, start: number, n: number, ...names: string[]): Shot[] => Array.from({ length: n }, (_, i) => [start + i * 2, failed(names[i % names.length]!, ip)])

/** Écrit le journal des connexions, dans l'ordre. Un compte absent du serveur devient « invalid user ». */
export function auth(m: Machine, ...shots: Shot[]) {
  const known = accountsOf(m).map((a) => a.name)
  const line = ([t, text]: Shot, i: number) => {
    const full = text.replace('sshd:', `sshd[${1210 + i * 3}]:`).replace(/(Failed password for )(\S+)/, (_, start: string, name: string) => `${start}${known.includes(name) ? '' : 'invalid user '}${name}`).replace(/ port$/, ` port ${40122 + ((i * 37) % 20000)} ssh2`)
    return `Jan 12 ${clock(t)} serveur ${full}\n`
  }
  put(m, AUTH, shots.toSorted(([a], [b]) => a - b).map(line).join(''), 'root', 0o640)
}

export type Hit = [at: number, ip: string, path: string, status?: number, size?: number, agent?: string]
/** Écrit le journal du site, au format d'origine de nginx. */
export const web = (m: Machine, ...hits: Hit[]) =>
  put(m, WEB, hits.toSorted(([a], [b]) => a - b).map(([t, ip, path, status = 200, size = 612, agent = 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0']) => `${ip} - - [12/Jan/2026:${clock(t)} +0100] "GET ${path} HTTP/1.1" ${status} ${size} "-" "${agent}"\n`).join(''), 'www-data')

/** Les lignes d'un fichier du serveur qui contiennent tous ces mots. */
export const linesOf = (m: Machine, path: string, ...words: string[]) => readRoot(m, path).split('\n').filter((l) => l && words.every((word) => l.includes(word)))
/** L'heure d'une ligne, telle qu'un joueur peut l'écrire. */
export const hourOf = (line: string) => {
  const time = line.match(/\d\d:\d\d:\d\d/)?.[0] ?? ''
  const short = time.slice(0, 5)
  return [time, short, short.replace(':', 'h'), short.replace(/^0/, ''), short.replace(/^0/, '').replace(':', 'h')]
}
/** Combien de fois chaque valeur revient, la plus fréquente d'abord. */
export const top = (values: string[]): [string, number][] => {
  const count = new Map<string, number>()
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1)
  return [...count].sort(([, a], [, b]) => b - a)
}

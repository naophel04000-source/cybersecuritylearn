import type { Answer, Mission, Move, Run, Step, World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { publicKey, saveRules, setFirewall } from '../engine/host'
import { get, locate, makeDir, write } from '../engine/shell/files'
import type { Demo } from './demo'
import { ipOf, office } from './office'

/** De quoi écrire un niveau en quelques lignes. Trois sortes d'étapes : agir, répondre, choisir. */
type Base = Pick<Step, 'say' | 'who' | 'goal' | 'hints' | 'seat' | 'table' | 'off' | 'miss' | 'mark'>

/** Le joueur agit dans le terminal. `done` : null si c'est fait, une phrase si c'est raté, '' s'il explore. */
export const act = ({ done, ...s }: Base & { solve: (w: World) => Move[]; done: (a: Run, w: World) => string | null }): Step => ({
  ...s, expects: 'run', check: (a, w) => (a.kind === 'run' ? done(a, w) : null),
})
const clean = (t: string) => t.trim().toLowerCase().replace(/[’]/g, "'").replace(/^["'`]|["'`.]$/g, '').trim()
/** Le joueur tape ce qu'il a trouvé. `solve` : les commandes qui font apparaître la réponse. */
export const find = ({ value, wrong, ...s }: Base & { value: (w: World) => string | string[]; wrong: string | ((v: string, w: World) => string); solve?: (w: World) => Move[] }): Step => ({
  ...s, expects: 'text',
  check: (a: Answer, w) => {
    if (a.kind !== 'text') return null
    if ([value(w)].flat().map(clean).includes(clean(a.value))) return null
    return typeof wrong === 'string' ? wrong : wrong(clean(a.value), w)
  },
  solution: (w) => ({ kind: 'text', value: [value(w)].flat()[0]! }),
})
/** Le joueur choisit. Chaque mauvaise réponse a son explication ; null marque la bonne. */
export const pick = ({ among, ...s }: Base & { among: [string, string | null][] }): Step => ({
  ...s, expects: 'choice', options: among.map(([o]) => o),
  check: (a) => (a.kind === 'choice' ? among.find(([o]) => o === a.value)?.[1] ?? null : null),
  solution: () => ({ kind: 'choice', value: among.find(([, why]) => why === null)![0] }),
})

export const shown = (a: Run, ...texts: string[]) => texts.every((t) => a.lines.some((l) => l.includes(t)))
export const server = (w: World) => w.net.hosts!.serveur!

export type Setup = NonNullable<Mission['setup']>
export const onServer = (prepare: (m: Machine, w: World) => void): Setup => (m, w) => { if (m.device === 'serveur') prepare(m, w) }
/** Le bureau, avec d'autres services installés sur le serveur. */
export const open = (w: World, ...ports: number[]) => {
  w.net.devices.find((d) => d.id === 'serveur')!.ports = ports
  return w
}
/** Pare-feu déjà allumé, avec ces règles. */
export const rules = (m: Machine, ...more: { action: 'allow' | 'deny'; port: string; from?: string }[]) => {
  saveRules(m, more.map((r) => ({ proto: r.port === 'any' ? 'any' : 'tcp', from: '0.0.0.0/0', ...r })))
  setFirewall(m, true)
}

/** Dépose un fichier, dossiers compris. */
export function put(m: Machine, path: string, content: string, owner = 'admin', mode = 0o644) {
  const folder = path.slice(0, path.lastIndexOf('/'))
  if (folder) makeDir(m, 'root', folder, true)
  write(m, 'root', path, content)
  Object.assign(get(m, 'root', path), { owner, mode })
}
export const has = (m: Machine, path: string) => {
  try {
    return !!locate(m, 'root', path).node
  } catch {
    return false
  }
}
export const modeOf = (m: Machine, path: string) => (has(m, path) ? get(m, 'root', path).mode & 0o777 : null)
/** Ajoute un compte au serveur, sans mot de passe utilisable. */
export function user(m: Machine, name: string, uid: number, hash = '!') {
  write(m, 'root', '/etc/passwd', `${name}:x:${uid}:${uid}::/home/${name}:/bin/bash\n`, true)
  write(m, 'root', '/etc/shadow', `${name}:${hash}:20465:0:99999:7:::\n`, true)
  makeDir(m, 'root', `/home/${name}`, true)
  Object.assign(get(m, 'root', `/home/${name}`), { owner: name, mode: 0o750 })
}
/** Une fois la leçon SSH passée, la clé du poste ouvre déjà le serveur. */
export function withKey(m: Machine, w: World) {
  const secret = '-----BEGIN OPENSSH PRIVATE KEY-----\nclé du poste\n-----END OPENSSH PRIVATE KEY-----\n'
  const key = `${publicKey(secret, 'tech@quai9')}\n`
  if (m.device === 'poste') {
    put(m, '/home/tech/.ssh/id_ed25519', secret, 'tech', 0o600)
    put(m, '/home/tech/.ssh/id_ed25519.pub', key, 'tech')
    put(m, '/home/tech/.ssh/known_hosts', `${ipOf(w, 'serveur')} ssh-ed25519\n`, 'tech', 0o600)
  } else put(m, '/home/admin/.ssh/authorized_keys', key, 'admin', 0o600)
  Object.assign(get(m, 'root', `${m.home}/.ssh`), { owner: m.user, mode: 0o700 })
}

/** Même entreprise, autres adresses : l'exemple montre la méthode, jamais la réponse de la mission. */
export function example(seed: number): World {
  const w = office(seed)
  w.net.devices.find((d) => d.id === 'poste')!.name = 'Poste d’Inès'
  return w
}
export const demo = (seed: number, beats: Demo['beats'], more: Partial<Demo> = {}): Demo => ({ step: 0, build: () => example(seed), beats, ...more })

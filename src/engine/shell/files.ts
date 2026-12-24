import type { FileNode, Machine } from '../machine'

export type Dir = FileNode & { type: 'dir' }
export type File = FileNode & { type: 'file' }
export type Right = 'r' | 'w' | 'x'

export const MISSING = 'Aucun fichier ou dossier de ce type'
export const DENIED = 'Permission non accordée'
export const IS_DIR = 'est un dossier'
export const NOT_DIR = 'N’est pas un dossier'
const TOO_LONG = 'Nom de fichier trop long'
const FULL = 'Aucun espace disponible sur le périphérique'
const PATH_MAX = 4096
const FILE_MAX = 1_000_000

/** Erreur prévue : son message s'affiche tel quel dans le terminal. */
export class ShellError extends Error {}
export const fail = (message: string): never => {
  throw new ShellError(message)
}
/** Renvoie le message d'une erreur prévue ; laisse passer un vrai bug. */
export const messageOf = (e: unknown) => {
  if (e instanceof ShellError) return e.message
  throw e
}

export const file = (content: string, owner: string, mode = 0o644): File => ({ type: 'file', content, mode, owner })
export function dir(entries: Record<string, FileNode>, owner: string, mode = 0o755): Dir {
  return { type: 'dir', entries: Object.assign(Object.create(null), entries), mode, owner }
}

// Une sauvegarde relue rend des objets ordinaires : hasOwn et defineProperty restent justes avec « __proto__ ».
const child = (d: Dir, name: string) => (Object.hasOwn(d.entries, name) ? d.entries[name] : undefined)
const attach = (d: Dir, name: string, node: FileNode) =>
  Object.defineProperty(d.entries, name, { value: node, enumerable: true, configurable: true, writable: true })
export const namesIn = (d: Dir) => Object.keys(d.entries).sort((a, b) => a.localeCompare(b, 'fr'))

export function can(node: FileNode, user: string, right: Right) {
  const bit = { r: 4, w: 2, x: 1 }[right]
  if (user === 'root') return right !== 'x' || node.type === 'dir' || (node.mode & 0o111) !== 0
  return ((node.owner === user ? node.mode >> 6 : node.mode) & bit) !== 0
}
const need = (node: FileNode, user: string, right: Right) => {
  if (!can(node, user, right)) fail(DENIED)
}

export const join = (base: string, name: string) => (base.endsWith('/') ? base + name : `${base}/${name}`)
export const baseName = (path: string) => path.replace(/\/+$/, '').split('/').pop()!

type Place = { path: string; node: FileNode | undefined; parent: Dir; name: string }

/** Suit un chemin dossier par dossier. Le dernier nom peut ne pas exister encore. */
export function locate(m: Machine, user: string, path: string): Place {
  if (!path) fail(MISSING)
  const parts = (path.startsWith('/') ? path : `${m.cwd}/${path}`).split('/').filter((p) => p && p !== '.')
  if (parts.join('/').length >= PATH_MAX || parts.some((p) => p.length > 255)) fail(TOO_LONG)
  const trail: { name: string; node: FileNode | undefined }[] = [{ name: '', node: m.root }]
  for (const name of parts) {
    const here = trail.at(-1)!.node ?? fail(MISSING)
    if (here.type !== 'dir') return fail(NOT_DIR)
    need(here, user, 'x')
    if (name !== '..') trail.push({ name, node: child(here, name) })
    else if (trail.length > 1) trail.pop()
  }
  const { name, node } = trail.at(-1)!
  if (node?.type === 'file' && /\/\.?$/.test(path)) fail(NOT_DIR)
  return { path: `/${trail.slice(1).map((t) => t.name).join('/')}`, node, name, parent: (trail.at(-2)?.node ?? m.root) as Dir }
}

export const get = (m: Machine, user: string, path: string): FileNode => locate(m, user, path).node ?? fail(MISSING)
export const isDir = (m: Machine, user: string, path: string) => {
  try {
    return get(m, user, path).type === 'dir'
  } catch (e) {
    messageOf(e)
    return false
  }
}

export function list(m: Machine, user: string, path: string): string[] {
  const node = get(m, user, path)
  if (node.type !== 'dir') return fail(NOT_DIR)
  need(node, user, 'r')
  return namesIn(node)
}

export function read(m: Machine, user: string, path: string): string {
  const node = get(m, user, path)
  if (node.type === 'dir') return fail(IS_DIR)
  need(node, user, 'r')
  return node.content
}

export function write(m: Machine, user: string, path: string, content: string, append = false) {
  const { node, parent, name, path: full } = locate(m, user, path)
  if (node?.type === 'dir' || path.endsWith('/')) return fail(IS_DIR)
  need(node ?? parent, user, 'w')
  if (full === '/dev/null') return
  const text = append && node ? node.content + content : content
  if (text.length > FILE_MAX) fail(FULL)
  if (node) {
    node.content = text
    delete node.size
  }
  else attach(parent, name, file(text, user))
}

export function makeDir(m: Machine, user: string, path: string, parents: boolean) {
  if (parents) {
    // Chaque dossier intermédiaire manquant est créé avant de suivre le chemin entier.
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++) {
      const start = parts.slice(0, i).join('/')
      if (start && !locate(m, user, start).node) makeDir(m, user, start, false)
    }
  }
  const { node, parent, name } = locate(m, user, path)
  if (node) return parents && node.type === 'dir' ? undefined : fail('Le fichier existe')
  need(parent, user, 'w')
  attach(parent, name, dir({}, user))
}

/** Retirer un nom, c'est modifier le dossier qui le contient. /tmp (sticky) protège en plus les fichiers des autres. */
function needRemoval(parent: Dir, node: FileNode, user: string) {
  need(parent, user, 'w')
  need(parent, user, 'x')
  if (parent.mode & 0o1000 && user !== 'root' && ![node.owner, parent.owner].includes(user)) fail('Opération non permise')
}

export function remove(m: Machine, user: string, path: string) {
  const { node, parent, name } = locate(m, user, path)
  if (!node) return fail(MISSING)
  if (node === m.root) return fail('Périphérique ou ressource occupé')
  needRemoval(parent, node, user)
  if (node.type === 'dir') {
    if (Object.keys(node.entries).length) need(node, user, 'r')
    for (const n of namesIn(node)) remove(m, user, join(path, n))
  }
  delete parent.entries[name]
}

const inside = (path: string, folder: string) => path === folder || path.startsWith(join(folder, ''))

export function copy(m: Machine, user: string, from: string, to: string) {
  const source = locate(m, user, from)
  const target = locate(m, user, to)
  if (!source.node) return fail(MISSING)
  if (source.path === target.path) return fail('source et destination identiques')
  if (source.node.type === 'file') {
    write(m, user, to, read(m, user, from))
    const made = target.path === '/dev/null' ? undefined : get(m, user, to)
    if (made?.type === 'file' && source.node.size) made.size = source.node.size
    if (made && !target.node) made.mode = source.node.mode & 0o777
    return
  }
  if (inside(target.path, source.path)) return fail('impossible de copier un dossier dans lui-même')
  if (target.node && target.node.type !== 'dir') return fail(NOT_DIR)
  const names = list(m, user, from)
  if (!target.node) makeDir(m, user, to, false)
  for (const n of names) copy(m, user, join(from, n), join(to, n))
  if (!target.node) get(m, user, to).mode = source.node.mode & 0o777
}

export function move(m: Machine, user: string, from: string, to: string) {
  const source = locate(m, user, from)
  const target = locate(m, user, to)
  const { node } = source
  if (!node) return fail(MISSING)
  if (source.path === target.path) return fail('source et destination identiques')
  if (node === m.root) return fail('Périphérique ou ressource occupé')
  if (node.type === 'dir' && inside(target.path, source.path)) return fail('impossible de déplacer un dossier dans lui-même')
  needRemoval(source.parent, node, user)
  need(target.parent, user, 'w')
  if (target.node) {
    needRemoval(target.parent, target.node, user)
    if (target.node.type === 'dir' && node.type !== 'dir') return fail(IS_DIR)
    if (target.node.type !== 'dir' && node.type === 'dir') return fail(NOT_DIR)
    if (target.node.type === 'dir' && Object.keys(target.node.entries).length) return fail('Le dossier n’est pas vide')
  } else if (node.type === 'file' && to.endsWith('/')) return fail(NOT_DIR)
  delete source.parent.entries[source.name]
  attach(target.parent, target.name, node)
}

/** « 640 », « u+x », « go-r,u=rw » : renvoie les nouveaux droits, ou null si illisible. */
export function parseMode(text: string, node: FileNode): number | null {
  if (/^[0-7]{1,4}$/.test(text)) return parseInt(text, 8)
  let mode = node.mode
  for (const clause of text.split(',')) {
    const [, who, op, what] = clause.match(/^([ugoa]*)([+=-])([rwxX]*)$/) ?? []
    if (who === undefined || what === undefined) return null
    const executable = node.type === 'dir' || (mode & 0o111) !== 0
    const bits = (/r/.test(what) ? 4 : 0) | (/w/.test(what) ? 2 : 0) | (/x/.test(what) || (/X/.test(what) && executable) ? 1 : 0)
    for (const [letter, shift] of [['u', 6], ['g', 3], ['o', 0]] as const) {
      if (who && !who.includes('a') && !who.includes(letter)) continue
      // Sans « u », « g » ni « o », l'umask 022 empêche d'ouvrir l'écriture aux autres.
      const mask = (!who && shift < 6 && op !== '-' ? bits & ~2 : bits) << shift
      if (op === '+') mode |= mask
      else if (op === '-') mode &= ~mask
      else mode = (mode & ~(7 << shift)) | mask
    }
  }
  return mode
}

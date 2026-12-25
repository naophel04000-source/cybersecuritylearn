import type { FileNode, Machine } from '../machine'
import { each, error, inputs, options, print, session, toLines, usage, type Context, type Run } from './context'
import { baseName, can, copy, DENIED, fail, get, IS_DIR, isDir, join, list, locate, makeDir, messageOf, MISSING, move, NOT_DIR, parseMode, read, remove, write } from './files'
import { glob, matcher } from './parse'

const bytes = (text: string) => new TextEncoder().encode(text).length
const sizeOf = (node: FileNode) => (node.type === 'dir' ? 4096 : node.size ?? bytes(node.content))
/** Le poids d'un dossier avec tout ce qu'il contient. */
const weigh = (node: FileNode): number => sizeOf(node) + (node.type === 'dir' ? Object.values(node.entries).reduce((sum, n) => sum + weigh(n), 0) : 0)

function rights(node: FileNode) {
  const bits = [...'rwxrwxrwx'].map((c, i) => (node.mode & (0o400 >> i) ? c : '-'))
  if (node.mode & 0o1000) bits[8] = bits[8] === 'x' ? 't' : 'T'
  return (node.type === 'dir' ? 'd' : '-') + bits.join('')
}
function readable(size: number) {
  if (size < 1024) return String(size)
  const power = Math.min(3, Math.floor(Math.log2(size) / 10))
  const value = size / 1024 ** power
  return `${value < 10 ? value.toFixed(1).replace('.', ',') : Math.ceil(value)}${'KMG'[power - 1]}`
}

export const GIGA = 1024 ** 3
const DISK = 50 * GIGA
/** La place prise par le système, que le jeu ne simule pas fichier par fichier. */
const SYSTEM = 11 * GIGA
export function diskUse(m: Machine) {
  const used = SYSTEM + weigh(m.root)
  return { used, free: Math.max(0, DISK - used), percent: Math.min(100, Math.ceil((used / DISK) * 100)) }
}
const df: Run = (ctx) => {
  const { on } = options(ctx, 'hT')
  const { used, free, percent } = diskUse(ctx.machine)
  const show = (n: number) => (on.has('h') ? readable(n) : String(Math.ceil(n / 1024)))
  const row = (...[name, size, use, left, part, at]: string[]) => `${name!.padEnd(17)}${size!.padStart(9)} ${use!.padStart(9)} ${left!.padStart(9)} ${part!.padStart(4)} ${at}`
  print(ctx, [row('Sys. de fichiers', on.has('h') ? 'Taille' : 'blocs de 1K', 'Utilisé', 'Dispo', 'Uti%', 'Monté sur'), row('/dev/sda1', show(DISK), show(used), show(free), `${percent}%`, '/')])
}
const du: Run = (ctx) => {
  const { on, rest } = options(ctx, 'sh')
  const show = (path: string, node: FileNode) => print(ctx, [`${on.has('h') ? readable(weigh(node)) : Math.ceil(weigh(node) / 1024)}\t${path}`])
  each(ctx, rest.length ? rest : ['.'], (p) => {
    // Sans -s, du pèse aussi chaque sous-dossier, du plus profond au plus proche.
    const deep = (path: string, node: FileNode) => {
      if (node.type === 'dir' && !on.has('s')) for (const [name, n] of Object.entries(node.entries)) if (n.type === 'dir') deep(join(path, name), n)
      show(path, node)
    }
    deep(p, get(ctx.machine, ctx.user, p))
  }, (p) => `du: impossible d’accéder à « ${p} »`)
}

const ls: Run = (ctx) => {
  const { on, rest } = options(ctx, 'laAhd1RtrS')
  const { machine, user } = ctx
  const show = (items: { name: string; node: FileNode }[]) => {
    const names = items.map(({ name }) => (ctx.screen && /[\s'"\\$*?;|&<>()]/.test(name) ? `'${name}'` : name))
    if (!on.has('l')) return print(ctx, ctx.screen && !on.has('1') ? (names.length ? [names.join('  ')] : []) : names)
    const sizes = items.map(({ node }) => (on.has('h') ? readable(sizeOf(node)) : String(sizeOf(node))))
    const size = Math.max(0, ...sizes.map((s) => s.length))
    const owner = Math.max(0, ...items.map(({ node }) => node.owner.length))
    // Le contrat ne garde pas la date des fichiers : elle est la même pour tous.
    print(ctx, items.map(({ node }, i) => {
      const links = node.type === 'dir' ? 2 + Object.values(node.entries).filter((n) => n.type === 'dir').length : 1
      return `${rights(node)} ${String(links).padStart(2)} ${node.owner.padEnd(owner)} ${node.owner.padEnd(owner)} ${sizes[i]!.padStart(size)} janv. 12 09:00 ${names[i]}`
    }))
  }
  const files: { name: string; node: FileNode }[] = []
  const folders: string[] = []
  const refused = (p: string) => `ls: impossible d’accéder à « ${p} »`
  each(ctx, rest.length ? rest : ['.'], (p) => {
    const node = get(machine, user, p)
    if (node.type === 'dir' && !on.has('d')) folders.push(p)
    else files.push({ name: p, node })
  }, refused)
  if (files.length) show(files)
  let first = !files.length
  const closed = (p: string) => `ls: impossible d’ouvrir le dossier « ${p} »`
  const enter = (p: string) => {
    const names = list(machine, user, p).filter((n) => on.has('a') || on.has('A') || !n.startsWith('.'))
    const items = [...(on.has('a') ? ['.', '..'] : []), ...names].map((name) => ({ name, node: get(machine, user, join(p, name)) }))
    // -t est accepté : toutes les dates étant égales, il ne change pas l'ordre.
    if (on.has('S')) items.sort((a, b) => sizeOf(b.node) - sizeOf(a.node))
    if (on.has('r')) items.reverse()
    if (rest.length > 1 || on.has('R')) print(ctx, [...(first ? [] : ['']), `${p}:`])
    first = false
    if (on.has('l')) print(ctx, [`total ${items.reduce((n, { node }) => n + Math.ceil(sizeOf(node) / 4096) * 4, 0)}`])
    show(items)
    if (on.has('R')) each(ctx, items.filter(({ name, node }) => node.type === 'dir' && name !== '.' && name !== '..').map(({ name }) => join(p, name)), enter, closed)
  }
  each(ctx, folders, enter, closed)
}

const cd: Run = (ctx) => {
  const { machine, user, args } = ctx
  if (args.length > 1) usage(`trop d’arguments. Pour un dossier dans un autre, relie-les par / : ${args.map((a) => a.replace(/^\/+|\/+$/g, '')).join('/')}`)
  const memory = session(machine)
  const asked = args[0] ?? machine.home
  const to = asked === '-' ? (memory.previous ?? fail('pas de dossier précédent')) : asked
  each(ctx, [to], () => {
    const { node, path } = locate(machine, user, to)
    if (!node) return fail(MISSING)
    if (node.type !== 'dir') return fail(NOT_DIR)
    if (!can(node, user, 'x')) return fail(DENIED)
    memory.previous = machine.cwd
    machine.cwd = path
    if (asked === '-') print(ctx, [path])
  }, (p) => `bash: cd: ${p}`)
}

const mkdir: Run = (ctx) => {
  const { on, rest } = options(ctx, 'p')
  if (!rest.length) usage('il manque un nom de dossier')
  each(ctx, rest, (p) => makeDir(ctx.machine, ctx.user, p, on.has('p')), (p) => `mkdir: impossible de créer le dossier « ${p} »`)
}

const touch: Run = (ctx) => {
  const { rest } = options(ctx, '')
  if (!rest.length) usage('il manque un nom de fichier')
  each(ctx, rest, (p) => {
    const { node } = locate(ctx.machine, ctx.user, p)
    if (!node) write(ctx.machine, ctx.user, p, '')
    else if (!can(node, ctx.user, 'w')) fail(DENIED)
  }, (p) => `touch: impossible de créer « ${p} »`)
}

const rm: Run = (ctx) => {
  const { on, rest } = options(ctx, 'rRf')
  const recursive = on.has('r') || on.has('R')
  if (!rest.length) return on.has('f') ? 0 : usage('il manque un nom de fichier')
  each(ctx, rest, (p) => {
    if (/(^|\/)\.\.?\/*$/.test(p)) return error(ctx, `rm: refus de supprimer « . » ou « .. » : « ${p} » ignoré`)
    const { node, path } = locate(ctx.machine, ctx.user, p)
    if (!node) return on.has('f') ? undefined : fail(MISSING)
    if (node.type === 'dir' && !recursive) return fail(IS_DIR)
    if (path === '/') return error(ctx, 'rm: il est dangereux d’opérer récursivement sur « / »')
    remove(ctx.machine, ctx.user, p)
  }, (p) => `rm: impossible de supprimer « ${p} »`)
}

/** Partie commune de cp et mv : plusieurs sources vont forcément dans un dossier. */
function transfer(ctx: Context, rest: string[], verbose: boolean, verb: string, action: (from: string, to: string) => void) {
  const to = rest.at(-1) ?? usage('il manque un fichier')
  const sources = rest.slice(0, -1)
  if (!sources.length) usage(`il manque la destination après « ${to} »`)
  const into = isDir(ctx.machine, ctx.user, to)
  if (sources.length > 1 && !into) fail(`la cible « ${to} » n’est pas un dossier`)
  each(ctx, sources, (p) => {
    const at = into ? join(to, baseName(p)) : to
    action(p, at)
    if (verbose) print(ctx, [`'${p}' -> '${at}'`])
  }, (p) => `${ctx.name}: impossible de ${verb} « ${p} » vers « ${to} »`)
}
const cp: Run = (ctx) => {
  const { on, rest } = options(ctx, 'rRapfv')
  const deep = ['r', 'R', 'a'].some((o) => on.has(o))
  transfer(ctx, rest, on.has('v'), 'copier', (from, to) => {
    if (!deep && isDir(ctx.machine, ctx.user, from)) return error(ctx, `cp: -r non spécifié ; dossier « ${from} » ignoré`)
    copy(ctx.machine, ctx.user, from, to)
  })
}
const mv: Run = (ctx) => {
  const { on, rest } = options(ctx, 'fv')
  transfer(ctx, rest, on.has('v'), 'déplacer', (from, to) => move(ctx.machine, ctx.user, from, to))
}

const chmod: Run = (ctx) => {
  // « -x » et « -w » sont des droits à retirer, pas des options.
  const [mode, ...paths] = ctx.args
  if (!mode || !paths.length) return usage('il faut des droits, puis un fichier')
  each(ctx, paths, (p) => {
    const node = get(ctx.machine, ctx.user, p)
    const next = parseMode(mode, node)
    if (next === null) return usage(`droits illisibles : « ${mode} »`)
    if (ctx.user !== 'root' && node.owner !== ctx.user) return fail('Opération non permise')
    node.mode = next
  }, (p) => `chmod: modification des droits de « ${p} »`)
}

const cat: Run = (ctx) => {
  const { on, rest } = options(ctx, 'n')
  let n = 0
  for (const { lines } of inputs(ctx, rest)) print(ctx, on.has('n') ? lines.map((l) => `${String(++n).padStart(6)}  ${l}`) : lines)
}

const part = (keep: (lines: string[], n: number) => string[]): Run => (ctx) => {
  ctx.args = ctx.args.flatMap((a) => (/^-\d+$/.test(a) ? ['-n', a.slice(1)] : [a]))
  const { values, rest } = options(ctx, 'f', 'n')
  const count = values.get('n') ?? '10'
  if (!/^\d+$/.test(count)) usage(`nombre de lignes incorrect : « ${count} »`)
  inputs(ctx, rest).forEach(({ name, lines }, i) => {
    if (rest.length > 1) print(ctx, [...(i ? [''] : []), `==> ${name} <==`])
    print(ctx, keep(lines, Number(count)))
  })
}

const wc: Run = (ctx) => {
  const { on, rest } = options(ctx, 'lwc')
  const rows = inputs(ctx, rest).map(({ name, lines }) => ({
    name,
    l: lines.length,
    w: lines.reduce((n, l) => n + (l.match(/\S+/g)?.length ?? 0), 0),
    c: lines.reduce((n, l) => n + bytes(l) + 1, 0),
  }))
  if (rows.length > 1) rows.push(rows.reduce((a, b) => ({ name: 'total', l: a.l + b.l, w: a.w + b.w, c: a.c + b.c })))
  const shown = (['l', 'w', 'c'] as const).filter((k) => !on.size || on.has(k))
  const width = shown.length === 1 && rows.length === 1 ? 0 : Math.max(...rows.map((r) => String(r.c).length))
  print(ctx, rows.map((r) => [...shown.map((k) => String(r[k]).padStart(width)), ...(r.name ? [r.name] : [])].join(' ')))
}

/** Parcourt un dossier. `visit` reçoit aussi les dossiers, comme find. */
function walk(ctx: Context, path: string, visit: (path: string, node: FileNode) => void) {
  const node = get(ctx.machine, ctx.user, path)
  visit(path, node)
  if (node.type === 'dir') each(ctx, [path], () => list(ctx.machine, ctx.user, path).forEach((n) => walk(ctx, join(path, n), visit)))
}

/** Un vrai Linux ne répond rien quand il ne trouve rien. Un débutant croit alors à une panne. */
const silent = (ctx: Parameters<Run>[0], text: string) => {
  if (ctx.screen && !ctx.lines.length) ctx.lines.push({ text, tone: 'help' })
}

const grep: Run = (ctx) => {
  const { on, values, rest } = options(ctx, 'invrRcElh', 'm')
  const most = Number(values.get('m') ?? Infinity)
  const [pattern, ...paths] = rest
  if (pattern === undefined) return usage('il manque le texte à chercher')
  const test = matcher(pattern, { extended: on.has('E'), ignoreCase: on.has('i') })
  const recursive = on.has('r') || on.has('R')
  let found = false
  const search = (name: string, lines: string[]) => {
    const prefix = (recursive || paths.length > 1) && !on.has('h') ? `${name}:` : ''
    const kept = lines.flatMap((text, i) => (test(text) !== on.has('v') ? [prefix + (on.has('n') ? `${i + 1}:` : '') + text] : [])).slice(0, most)
    found ||= kept.length > 0
    print(ctx, on.has('l') ? (kept.length ? [name] : []) : on.has('c') ? [prefix + kept.length] : kept)
  }
  if (recursive) {
    each(ctx, paths.length ? paths : ['.'], (p) => walk(ctx, p, (path, node) => {
      if (node.type === 'file') each(ctx, [path], () => search(path, toLines(read(ctx.machine, ctx.user, path))))
    }))
  } else for (const { name, lines } of inputs(ctx, paths)) search(name, lines)
  silent(ctx, 'grep n’a trouvé aucune ligne.')
  return found ? 0 : 1
}

const sort: Run = (ctx) => {
  const { on, values, rest } = options(ctx, 'rnuh', 'tk')
  const column = values.get('k')
  if (column && !/^\d+/.test(column)) usage('-k attend un numéro de colonne')
  const part = (l: string) => (column ? (values.has('t') ? l.split(values.get('t')!) : l.trim().split(/\s+/))[parseInt(column) - 1] ?? '' : l)
  const value = (l: string) => (parseFloat(part(l).replace(',', '.')) || 0) * (on.has('h') ? 1024 ** ('KMG'.indexOf(part(l).match(/^[\d.,]+([KMG])/)?.[1] ?? ' ') + 1) : 1)
  const lines = inputs(ctx, rest).flatMap((i) => i.lines)
  lines.sort((a, b) => (on.has('n') || on.has('h') ? value(a) - value(b) : column ? part(a).localeCompare(part(b), 'fr') : 0) || a.localeCompare(b, 'fr'))
  if (on.has('r')) lines.reverse()
  print(ctx, on.has('u') ? [...new Set(lines)] : lines)
}

const uniq: Run = (ctx) => {
  const { on, rest } = options(ctx, 'c')
  const groups: { text: string; n: number }[] = []
  for (const text of inputs(ctx, rest.slice(0, 1))[0]?.lines ?? []) {
    const last = groups.at(-1)
    if (last?.text === text) last.n++
    else groups.push({ text, n: 1 })
  }
  print(ctx, groups.map(({ text, n }) => (on.has('c') ? `${String(n).padStart(7)} ${text}` : text)))
}

const cut: Run = (ctx) => {
  const { values, rest } = options(ctx, '', 'df')
  const by = values.get('d') ?? '\t'
  const fields = values.get('f') ?? usage('il manque les colonnes : -f')
  if (by.length !== 1) usage('le séparateur doit être un seul caractère')
  const ranges = fields.split(',').map((f) => {
    const [, from, dash, to] = f.match(/^(\d*)(-?)(\d*)$/) ?? []
    if (!from && !to) usage(`colonnes illisibles : « ${fields} »`)
    return [Number(from || 1), dash ? Number(to || Infinity) : Number(from)] as const
  })
  for (const { lines } of inputs(ctx, rest))
    print(ctx, lines.map((l) => (l.includes(by) ? l.split(by).filter((_, i) => ranges.some(([a, b]) => i + 1 >= a && i + 1 <= b)).join(by) : l)))
}

const find: Run = (ctx) => {
  const at = ctx.args.findIndex((a) => a.startsWith('-'))
  const paths = at < 0 ? ctx.args : ctx.args.slice(0, at)
  const tests: ((path: string, node: FileNode) => boolean)[] = []
  for (let i = at < 0 ? ctx.args.length : at; i < ctx.args.length; i += 2) {
    const [key, value] = [ctx.args[i]!, ctx.args[i + 1]]
    if (!['-name', '-iname', '-type', '-user', '-perm'].includes(key)) usage(`option non reconnue « ${key} »`)
    if (value === undefined) return usage(`il manque une valeur après ${key}`)
    if (key === '-name') tests.push((p) => glob(value, baseName(p) || '/'))
    else if (key === '-iname') tests.push((p) => glob(value.toLowerCase(), baseName(p).toLowerCase() || '/'))
    else if (key === '-user') tests.push((_, node) => node.owner === value)
    // « -002 » : au moins ces droits. « 644 » : exactement ceux-là.
    else if (key === '-perm') tests.push((_, node) => (/^-[0-7]+$/.test(value) ? (node.mode & parseInt(value.slice(1), 8)) === parseInt(value.slice(1), 8) : /^[0-7]+$/.test(value) ? (node.mode & 0o7777) === parseInt(value, 8) : usage('-perm attend des chiffres, comme -002')))
    else if (value === 'f' || value === 'd') tests.push((_, node) => (node.type === 'dir') === (value === 'd'))
    else usage('-type attend f (fichier) ou d (dossier)')
  }
  each(ctx, paths.length ? paths : ['.'], (p) => walk(ctx, p, (path, node) => {
    if (tests.every((t) => t(path, node))) print(ctx, [path])
  }))
  silent(ctx, 'find n’a rien trouvé à partir d’ici.')
}

const echo: Run = (ctx) => {
  const [first, ...rest] = ctx.args
  const flags = first && /^-[neE]+$/.test(first) ? first : ''
  const text = (flags ? rest : ctx.args).join(' ')
  // Une sortie est ici une suite de lignes : -n est accepté mais ne peut pas retirer le saut final.
  print(ctx, (flags.includes('e') ? text.replace(/\\([nt\\])/g, (_, c: string) => ({ n: '\n', t: '\t' })[c] ?? c) : text).split('\n'))
}

const nano: Run = (ctx) => {
  const { rest } = options(ctx, '')
  if (rest.length !== 1) return usage('il faut un nom de fichier')
  try {
    const { node, path } = locate(ctx.machine, ctx.user, rest[0]!)
    if (node) read(ctx.machine, ctx.user, path)
    ctx.result.edit = path
    session(ctx.machine).asRoot = ctx.user === 'root' ? path : undefined
  } catch (e) {
    error(ctx, `nano: ${rest[0]}: ${messageOf(e)}`)
  }
}

export const FILE_COMMANDS: Record<string, Run> = {
  ls, cd, df, du, mkdir, touch, rm, cp, mv, chmod, cat, wc, grep, sort, uniq, cut, find, echo, nano,
  pwd: (ctx) => print(ctx, [ctx.machine.cwd]),
  head: part((lines, n) => lines.slice(0, n)),
  tail: part((lines, n) => lines.slice(Math.max(0, lines.length - n))),
}

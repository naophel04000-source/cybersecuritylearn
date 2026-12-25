import type { Machine, Shell, ShellOutput } from '../machine'
import type { Network } from '../network'
import { now, readRoot, tick } from '../host'
import { deviceById } from '../network'
import { ELSEWHERE, type Line } from '../terminal'
import { cisco, iosComplete, iosPrompt } from './cisco'
import { error, near, options, print, session, toLines, toText, usage, UsageError, type Context, type Run } from './context'
import { annuaire } from '../domain'
import { etage } from '../switch'
import { create as linux, userOf } from './disk'
import { FILE_COMMANDS } from './fileCommands'
import { can, fail, get, isDir, join, list, locate, messageOf, MISSING, namesIn, read, write } from './files'
import { MANUAL } from './manual'
import { NETWORK_COMMANDS } from './networkCommands'
import { powershell, psComplete, psPrompt } from './powershell'
import { cutOff, hangUp, SERVER_COMMANDS } from './serverCommands'
import { expand, glob, parse, type Command, type Pipeline } from './parse'

const HISTORY_MAX = 500

/** Programmes courants absents du jeu : on oriente, comme ELSEWHERE. */
const ABSENT: Record<string, string> = {
  vi: 'Ici, l’éditeur est nano.', vim: 'Ici, l’éditeur est nano.', emacs: 'Ici, l’éditeur est nano.',
  less: 'Pour lire un fichier : cat, head ou tail', more: 'Pour lire un fichier : cat, head ou tail',
  top: 'Pour voir les programmes : ps aux', htop: 'Pour voir les programmes : ps aux', tree: 'Pour voir les sous-dossiers : ls -R', reboot: 'Ici, les machines restent allumées.', shutdown: 'Ici, les machines restent allumées.',
  cls: 'Commande Windows. Sous Linux : clear', dir: 'Commande Windows. Sous Linux : ls', tracert: 'Commande Windows. Sous Linux : traceroute',
  wget: 'Pour télécharger une page : curl -o <fichier> <adresse>', su: 'Pour passer root : sudo -i',
  killall: 'Ici, un par un : ps aux donne le PID, puis kill <PID>', pkill: 'Ici, un par un : ps aux donne le PID, puis kill <PID>', locate: 'Pour chercher un fichier : find <dossier> -name "<nom>"',
  dpkg: 'Pour voir les programmes installés : apt list --installed', service: 'Ancienne commande. Aujourd’hui : systemctl restart <service>', stat: 'Pour les droits et la taille : ls -l <fichier>',
  show: 'Commande d’un switch. D’abord : ssh admin@switch.quai9.lan', enable: 'Commande d’un switch. D’abord : ssh admin@switch.quai9.lan', configure: 'Commande d’un switch. D’abord : ssh admin@switch.quai9.lan',
  file: 'Pour deviner un fichier, lis son début : head -n 1 <fichier>', tee: 'Pour écrire dans un fichier : <commande> > <fichier>', rmdir: 'Pour supprimer un dossier : rm -r <dossier>', usermod: 'Pour verrouiller un compte : passwd -l <compte>',
}

const man: Run = (ctx) => {
  const name = ctx.args[0] ?? usage('de quelle commande veux-tu le manuel ?')
  if (!Object.hasOwn(MANUAL, name)) return error(ctx, `Aucune entrée de manuel pour ${name}`)
  print(ctx, [`${name} : ${MANUAL[name]!.text}`, `Exemple : ${MANUAL[name]!.example}`])
}

const help: Run = (ctx) => {
  const names = Object.keys(MANUAL)
  for (const group of new Set(names.map((n) => MANUAL[n]!.group)))
    ctx.lines.push({ text: `${group} : ${names.filter((n) => MANUAL[n]!.group === group).join(' ')}`, tone: 'help' })
  ctx.lines.push({ text: 'man <commande> : explication et exemple', tone: 'help' })
}

const sudo: Run = (ctx) => {
  const { machine } = ctx
  const [name, ...args] = ctx.args
  if (!name) return usage('il manque la commande à lancer')
  if (name === '-u') {
    // Agir comme un autre compte : la façon la plus simple de vérifier ce qu'il peut lire.
    const [user = '', program, ...rest] = args
    if (!program) return usage('sudo -u attend un utilisateur, puis une commande')
    if (!readRoot(machine, '/etc/passwd').split('\n').some((l) => l.startsWith(`${user}:`))) return error(ctx, `sudo: utilisateur inconnu : ${user}`)
    Object.assign(ctx, { user, name: program, args: rest })
    return launch(ctx)
  }
  if (['-i', '-s', 'su'].includes(name)) {
    machine.user = 'root'
    if (name !== '-s') machine.cwd = '/root'
    machine.home = '/root'
    return
  }
  // cd change le terminal lui-même : ce n'est pas un programme que sudo peut lancer.
  if (name === 'cd') return error(ctx, 'sudo: cd : commande introuvable')
  Object.assign(ctx, { user: 'root', name, args })
  return launch(ctx)
}

const exit: Run = ({ machine, result }) => {
  const user = Object.hasOwn(machine, 'root') ? userOf(machine.device) : machine.home === '/root' && machine.user === 'root' ? 'root' : userOf(machine.device)
  if (machine.user === user) result.exit = true
  else Object.assign(machine, { user, home: `/home/${user}`, cwd: `/home/${user}` })
}

const COMMANDS = new Map<string, Run>(Object.entries({
  ...FILE_COMMANDS,
  ...NETWORK_COMMANDS,
  ...SERVER_COMMANDS,
  man, help, aide: help, sudo, exit, logout: exit,
  whoami: (ctx) => print(ctx, [ctx.user]),
  id: (ctx) => print(ctx, [ctx.user === 'root' ? 'uid=0(root) gid=0(root) groupes=0(root)' : `uid=1000(${ctx.user}) gid=1000(${ctx.user}) groupes=1000(${ctx.user}),27(sudo)`]),
  hostname: (ctx) => print(ctx, options(ctx, 'If').on.has('I') ? [deviceById(ctx.net, ctx.machine.device).nics.map((n) => n.ip).join(' ')] : [ctx.machine.hostname]),
  uname: (ctx) => {
    const { on } = options(ctx, 'asnrm')
    const parts = { s: 'Linux', n: ctx.machine.hostname, r: '6.8.0-45-generic', v: '#45-Ubuntu SMP PREEMPT_DYNAMIC', m: 'x86_64', o: 'GNU/Linux' }
    print(ctx, [Object.entries(parts).filter(([k]) => on.has('a') || on.has(k) || (!on.size && k === 's')).map(([, v]) => v).join(' ')])
  },
  date: (ctx) => {
    if (ctx.args.length) usage('ici, date s’utilise seul')
    print(ctx, [now().toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short' })])
  },
  history: (ctx) => {
    if (options(ctx, 'c').on.has('c')) ctx.machine.history.length = 0
    else print(ctx, ctx.machine.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`))
  },
  clear: ({ result }) => {
    result.clear = true
    result.lines = []
  },
} satisfies Record<string, Run>))

const NAMES = [...COMMANDS.keys()].filter((n) => n !== 'aide').sort()

/** Ce que le joueur voulait sans doute taper. */
function guess(name: string, args: string[]): string | undefined {
  const rest = args.map((a) => ` ${a}`).join('')
  const [, glued = '', tail] = name.match(/^([a-z]+)(-.+|\.\.|\/.*|~)$/) ?? []
  if (COMMANDS.has(glued)) return `Il manque une espace : ${glued} ${tail}${rest}`
  const found = NAMES.filter((n) => near(name, n))
  return found.length && found.length < 4 ? `Tu voulais dire : ${found.join(' ou ')} ?` : undefined
}

function launch(ctx: Context): number {
  const { name, machine, user } = ctx
  const command = COMMANDS.get(name)
  if (!command) {
    if (name.includes('/')) {
      try {
        const node = get(machine, user, name)
        error(ctx, `bash: ${name}: ${node.type === 'dir' ? 'est un dossier' : can(node, user, 'x') ? 'les scripts ne s’exécutent pas ici' : 'Permission non accordée'}`)
        return 126
      } catch (e) {
        error(ctx, `bash: ${name}: ${messageOf(e)}`)
        return 127
      }
    }
    const lower = name.toLowerCase()
    const hint = /^(get|set|new|add|remove|search|start|stop|unlock|disable|enable)-/.test(lower) ? 'Commande Windows. D’abord : ssh admin@annuaire.quai9.lan' : COMMANDS.has(lower) ? `Linux distingue les majuscules : ${lower}` : [ELSEWHERE, ABSENT].find((t) => Object.hasOwn(t, lower))?.[lower] ?? guess(lower, ctx.args)
    error(ctx, `${name} : commande introuvable`)
    ctx.lines.push({ text: hint ?? 'Tape help pour voir les commandes.', tone: 'help' })
    return 127
  }
  if (ctx.args[0] === '--help') Object.assign(ctx, { name: 'man', args: [name] })
  const before = ctx.lines.length
  try {
    const code = (ctx.name === 'man' ? man : command)(ctx)
    return code ?? (ctx.lines.slice(before).some((l) => l.tone === 'error') ? 1 : 0)
  } catch (e) {
    error(ctx, `${ctx.name}: ${messageOf(e)}`)
    if (e instanceof UsageError && Object.hasOwn(MANUAL, ctx.name)) ctx.lines.push({ text: `Exemple : ${MANUAL[ctx.name]!.example}`, tone: 'help' })
    return e instanceof UsageError ? 2 : 1
  }
}

/** Le dossier courant, comme l'invite l'écrit. */
const place = (m: Machine) => (m.cwd === m.home || m.cwd.startsWith(`${m.home}/`) ? `~${m.cwd.slice(m.home.length)}` : m.cwd)

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const digits = (text: string) => text.replace(/\D/g, '')
/** Ce qui, dans le dossier `base`, s'appelle presque `name` : à un accent, une majuscule ou une lettre près. Un autre numéro est un autre fichier. */
const alike = (m: Machine, base: string, name: string) => matches(m, `${base}*`).filter((path) => {
  const [a, b] = [plain(path.slice(base.length)), plain(name)]
  return a === b || (b.length > 2 && digits(a) === digits(b) && near(a, b))
})

/** Un chemin introuvable existe peut-être ailleurs, ou presque sous ce nom : on oriente, comme pour une commande inconnue. */
function astray(m: Machine, net: Network, paths: string[]): string | undefined {
  const home = (on: Machine, name: string) => matches({ ...on, cwd: on.home }, name).length > 0
  for (const path of paths) {
    if (path.startsWith('-') || matches(m, path).length) continue
    const inside = path.replace(/^\/+/, '')
    if (inside !== path && matches(m, inside).length) return `Le / du début part de la racine du disque. Sans lui : ${inside}`
    // Le même chemin existe sur l'autre machine : c'est de place qu'il faut changer, pas de nom.
    const [desk, far] = [net.hosts?.poste, net.hosts?.serveur]
    if (desk && m.device !== 'poste' && home(desk, path)) return `Ce chemin existe sur ton poste, mais tu es sur ${m.hostname}. Reviens avec : exit`
    if (far && m.device === 'poste' && home(far, path)) return 'Ce chemin existe sur le serveur, mais tu es sur ton poste.'
    let base = inside === path ? '' : '/'
    const name = inside.split('/').find((part) => !part || !matches(m, base + part).length || !(base += `${part}/`))
    if (!name) continue
    if (!base && m.cwd !== m.home && home(m, name)) return `Ce chemin part de ton dossier, mais tu es dans ${place(m)}. Reviens avec : cd`
    const found = alike(m, base, name)
    if (found.length === 1 && plain(found[0]!) === plain(base + name)) return `Linux distingue majuscules et accents. Le nom exact : ${found[0]}`
    if (found.length && found.length < 4) return `Tu voulais dire : ${found.join(' ou ')} ?`
    if (base) continue
    const deeper = matches(m, '*/').flatMap((folder) => alike(m, folder, name)).filter((p) => isDir(m, m.user, p))
    if (deeper.length === 1) return `Ce dossier est rangé plus loin : ${deeper[0]}`
  }
}

function runCommand(m: Machine, net: Network, command: Command, stdin: string[] | null, last: boolean, result: ShellOutput) {
  const memory = session(m)
  const variables: Record<string, string> = { HOME: m.home, USER: m.user, PWD: m.cwd, HOSTNAME: m.hostname, SHELL: '/bin/bash', '?': String(memory.code) }
  const variable = (name: string) => (Object.hasOwn(variables, name) ? variables[name]! : '')
  const words = command.words.flatMap((w) => {
    const { text, pattern, wild } = expand(w, variable, m.home)
    // Une variable vide sans guillemets disparaît de la ligne, comme dans bash.
    if (!text && w.every((p) => p.kind === 'plain')) return []
    const found = wild ? matches(m, pattern) : []
    return found.length ? found : [text]
  })

  const lines: Line[] = []
  const orient = (to: Line[], paths: string[]) => {
    const lost = to.filter((l) => l.tone === 'error' && l.text.endsWith(MISSING))
    const text = lost.length > 0 && (astray(m, net, paths.filter((p) => lost.some((l) => l.text.includes(p)))) ?? (words[0] === 'cd' && 'Pour voir ce qu’il y a ici : ls'))
    if (text) to.push({ text, tone: 'help' })
  }
  let out: { path: string; append: boolean } | null = null
  let err: string | null = null
  try {
    for (const { op, to } of command.redirects) {
      const path = expand(to, variable, m.home).text
      try {
        if (op === '<') stdin = toLines(read(m, m.user, path))
        else {
          // bash ouvre, et vide, le fichier avant de lancer la commande.
          write(m, m.user, path, '', op.endsWith('>>'))
          if (op.startsWith('2')) err = path
          else out = { path, append: op === '>>' }
        }
      } catch (e) {
        fail(`${path}: ${messageOf(e)}`)
      }
    }
  } catch (e) {
    result.lines.push({ text: `bash: ${messageOf(e)}`, tone: 'error' })
    orient(result.lines, command.redirects.map(({ to }) => expand(to, variable, m.home).text))
    memory.code = 1
    return []
  }

  const [name, ...args] = words
  memory.code = name === undefined ? 0 : launch({ machine: m, net, user: m.user, name, args, stdin, screen: last && !out, lines, result })
  orient(lines, args)

  const isOut = (l: Line) => !l.tone || !!command.merge
  const save = (path: string, kept: Line[]) => {
    try {
      // Le fichier vient d'être vidé (ou gardé avec >>) : ajouter suffit dans les deux cas.
      write(m, m.user, path, toText(kept.map((l) => l.text)), true)
    } catch (e) {
      result.lines.push({ text: `bash: ${path}: ${messageOf(e)}`, tone: 'error' })
      memory.code = 1
    }
  }
  if (out) save(out.path, lines.filter(isOut))
  if (err !== null) save(err, lines.filter((l) => !isOut(l)))
  result.lines = result.lines.concat(lines.filter((l) => (isOut(l) ? last && !out : err === null)))
  return lines.filter(isOut).map((l) => l.text)
}

/** Fichiers qui correspondent à un motif comme « logs/*.txt », un dossier à la fois. */
function matches(m: Machine, pattern: string): string[] {
  let found = [pattern.startsWith('/') ? '/' : '']
  for (const part of pattern.split('/').filter(Boolean)) {
    found = found.flatMap((base) => {
      try {
        const name = part.replace(/\\([\s\S])/g, '$1')
        if (!/(^|[^\\])[*?]/.test(part.replace(/\\\\/g, ''))) return locate(m, m.user, base + name).node ? [`${base}${name}/`] : []
        return list(m, m.user, base || '.').filter((n) => glob(part, n) && (!n.startsWith('.') || part.startsWith('.'))).map((n) => `${base}${n}/`)
      } catch (e) {
        messageOf(e)
        return []
      }
    })
  }
  const folder = pattern.endsWith('/')
  return found.filter((p) => p && (!folder || isDir(m, m.user, p))).map((p) => (folder || p === '/' ? p : p.slice(0, -1)))
}

/** La machine au bout de la connexion ssh, ou celle devant laquelle on est assis. */
const current = (m: Machine): Machine => (session(m).remote ? current(session(m).remote!.machine) : m)
/** La machine depuis laquelle la dernière connexion a été ouverte. */
const origin = (m: Machine): Machine => (session(m).remote && session(session(m).remote!.machine).remote ? origin(session(m).remote!.machine) : m)

function execute(seat: Machine, net: Network, input: string): ShellOutput {
  const result: ShellOutput = { lines: [] }
  const m = current(seat)
  tick(m)
  const { ask } = session(m)
  if (input.endsWith('^C')) {
    // Ctrl+C : ni la ligne ni la question en attente n'iront plus loin.
    session(m).ask = undefined
    return result
  }
  if (ask) {
    session(m).ask = undefined
    ask.answer(input, result)
  } else if (m.win) powershell(m, net, input, result)
  else if (m.ios) cisco(m, net, input, result)
  else runLine(m, net, input, result)
  const from = origin(seat)
  const { remote } = session(from)
  if (!remote) return result
  if (result.exit) {
    hangUp(from)
    result.exit = false
    result.lines.push({ text: `Connection to ${remote.ip} closed.` })
  } else if (cutOff({ net, machine: from })) {
    hangUp(from)
    result.lines.push({ text: 'client_loop: send disconnect: Broken pipe', tone: 'error' }, { text: 'Connexion coupée. Répare depuis le serveur lui-même.', tone: 'help' })
  }
  return result
}

function runLine(m: Machine, net: Network, input: string, result: ShellOutput): ShellOutput {
  if (!input.trim()) return result
  m.history.push(input.trim())
  if (m.history.length > HISTORY_MAX) m.history.shift()
  let pipelines: Pipeline[]
  try {
    pipelines = parse(input)
  } catch (e) {
    session(m).code = 2
    result.lines.push({ text: messageOf(e), tone: 'error' })
    return result
  }
  for (const { when, commands } of pipelines) {
    const { code } = session(m)
    if ((when === '&&' && code !== 0) || (when === '||' && code === 0)) continue
    let stdin: string[] | null = null
    commands.forEach((c, i) => {
      stdin = runCommand(m, net, c, stdin, i === commands.length - 1, result)
    })
    // L'éditeur ou la fermeture prend la main : la suite de la ligne n'a plus de terminal.
    if (result.exit || result.edit) break
  }
  return result
}

function complete(seat: Machine, input: string) {
  const m = current(seat)
  if (m.win) return psComplete(m, input)
  if (m.ios) return iosComplete(m, input)
  const typed = input.match(/(?:\\[\s\S]|[^\s\\|;&<>])*$/)![0]
  const start = input.slice(0, input.length - typed.length)
  const before = start.split(/[|;&]/).at(-1)!.trim().split(/\s+/).filter((w) => w && w !== 'sudo')
  const word = typed.replace(/\\([\s\S])/g, '$1')
  const slash = word.lastIndexOf('/') + 1
  const command = before[0]
  let prefix = ''
  let found: { name: string; end: string }[]
  if (!/[<>]\s*$/.test(start) && ((!command && !slash) || (command === 'man' && before.length === 1))) found = NAMES.map((name) => ({ name, end: ' ' }))
  else if (command === 'ip' && before.length === 1) found = ['address', 'neigh', 'route'].map((name) => ({ name, end: '' }))
  else {
    prefix = word.slice(0, slash)
    try {
      const path = prefix.replace(/^~\//, `${m.home}/`) || '.'
      const node = get(m, m.user, path)
      found = node.type === 'dir' && can(node, m.user, 'r') ? namesIn(node).map((name) => ({ name, end: isDir(m, m.user, join(path, name)) ? '/' : ' ' })) : []
    } catch (e) {
      messageOf(e)
      found = []
    }
    if (command === 'cd') found = found.filter((f) => f.end === '/')
  }
  const partial = word.slice(prefix.length)
  found = found.filter(({ name }) => name.startsWith(partial) && (partial.startsWith('.') || !name.startsWith('.')))
  if (!found.length) return { value: input, options: [] }
  const [first, ...others] = found
  let common = first!.name
  for (const { name } of others) while (!name.startsWith(common)) common = common.slice(0, -1)
  const escape = (s: string) => s.replace(/[\s'"\\$*?;|&<>()#`]/g, '\\$&')
  return {
    value: start + (common === partial ? typed : escape(prefix + common)) + (others.length ? '' : first!.end),
    options: others.length ? found.map(({ name, end }) => name + end.trim()) : [],
  }
}

/** Un fichier ouvert par « sudo nano » s'enregistre en root, comme le ferait l'éditeur lancé ainsi. */
function editor(m: Machine, path: string) {
  return session(m).asRoot !== undefined && locate(m, 'root', path).path === session(m).asRoot ? 'root' : m.user
}

const create = (net: Network, device: string) => ({ windows: annuaire, ios: etage, linux })[deviceById(net, device).os ?? 'linux'](net, device)

export const shell: Shell = {
  create,
  execute,
  complete,
  current,
  secret: (m) => !!session(current(m)).ask?.secret,
  prompt: (seat) => {
    const m = current(seat)
    const { ask } = session(m)
    if (ask) return ask.label
    if (m.win) return psPrompt(m)
    if (m.ios) return iosPrompt(m)
    return `${m.user}@${m.hostname}:${place(m)}${m.user === 'root' ? '#' : '$'} `
  },
  readFile: (seat, path) => {
    const m = current(seat)
    try {
      return read(m, editor(m, path), path)
    } catch (e) {
      messageOf(e)
      return null
    }
  },
  writeFile: (seat, path, content) => {
    const m = current(seat)
    try {
      write(m, editor(m, path), path, content)
      return null
    } catch (e) {
      return messageOf(e)
    }
  },
}

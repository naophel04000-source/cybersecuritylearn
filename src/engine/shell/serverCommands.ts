import { fromBase64, decrypt, encrypt, hashPassword, sha256, toBase64 } from '../crypto'
import { accountsOf, allowed, authLog, banned, blocked, failures, firewallOn, inTunnel, isOn, jail, knows, openPorts, passing, passwordAllowed, policyOf, processes, publicKey, readRoot, rulesOf, saveRules, SERVICES, setFirewall, setHash, setPassword, setPolicy, setService, sshOption, trusts, tunnel, userAllowed, WG, wgKey, type Rule } from '../host'
import type { Machine, ShellOutput } from '../machine'
import { request } from '../http'
import { deviceById, isIp, route, toInt, toIp } from '../network'
import { select, SqlError, type Row } from '../sql'
import { ask, error, inputs, options, print, session, toLines, toText, usage, type Context, type Run } from './context'
import { DENIED, dir, fail, get, join, list, makeDir, messageOf, read, remove, write } from './files'
import type { Cli } from './cisco'
import { ADMIN } from './disk'
import { address } from './networkCommands'

const needRoot = (ctx: Context, why = 'il faut être root. Ajoute sudo devant') => ctx.user === 'root' || fail(why)
const say = (result: ShellOutput, ...texts: string[]) => texts.forEach((text) => result.lines.push({ text }))
const oops = (result: ShellOutput, text: string) => void result.lines.push({ text, tone: 'error' })

// ——— SSH
const exists = (m: Machine, user: string, path: string) => {
  try {
    return get(m, user, path)
  } catch (e) {
    messageOf(e)
    return null
  }
}

/** Trouve la machine derrière un nom et vérifie qu'elle écoute. */
function reachSsh(ctx: Context, host: string) {
  const { net, machine } = ctx
  const ip = address(ctx, host) ?? fail(`Could not resolve hostname ${host}: Nom ou service inconnu`)
  const trip = route(net, machine.device, ip)
  const id = trip.path.at(-1)!
  const from = deviceById(net, machine.device).nics[0]!.ip
  const cannot = (why: string) => fail(`connect to host ${host} port 22: ${why}`)
  if (!trip.ok) cannot('No route to host')
  // ufw jette le paquet sans répondre ; fail2ban, lui, refuse.
  if (blocked(net, id, from, 22)) cannot(banned(net.hosts![id]!).includes(from) ? 'Connection refused' : 'Connection timed out')
  const target = net.hosts?.[id]
  if (!target || !openPorts(net, id).includes(22)) return cannot('Connection refused')
  return { target, ip, from, id }
}

/** Demande un mot de passe, trois essais au plus, puis continue. */
function password(ctx: Context, target: Machine, user: string, host: string, from: string, then: (result: ShellOutput) => void, left = 3) {
  ask(ctx.machine, `${user}@${host}'s password: `, true, (text, result) => {
    if (target.win || target.ios ? user === target.user && text === ADMIN : knows(target, user, text)) return then(result)
    authLog(target, `sshd[1900]: Failed password for ${user} from ${from} port 52144 ssh2`)
    if (left > 1) {
      oops(result, 'Permission denied, please try again.')
      return password(ctx, target, user, host, from, then, left - 1)
    }
    oops(result, `${user}@${host}: Permission denied (publickey,password).`)
  })
}

/** Même disque et mêmes services : seuls l'utilisateur et le dossier courant sont propres à cette connexion. */
function connect(from: Machine, target: Machine, ip: string, user: string, cli?: Cli) {
  const home = accountsOf(target).find((a) => a.name === user)?.home ?? target.home
  session(from).remote = { ip, machine: Object.assign(Object.create(target) as Machine, { user, home, cwd: home, history: [], cli }) }
  // Le même objet des deux côtés : le mode du switch est ainsi sauvegardé avec le poste.
  if (Object.hasOwn(from, 'root')) from.remote = { device: target.device, ip, user, cli }
}
export function hangUp(from: Machine) {
  session(from).remote = undefined
  if (Object.hasOwn(from, 'root')) delete from.remote
}
/** Rouvre les connexions ssh d'une partie relue après un rechargement de la page. */
export function relink(hosts: Record<string, Machine>) {
  for (const m of Object.values(hosts)) {
    const target = m.remote && hosts[m.remote.device]
    if (target && !session(m).remote) connect(m, target, m.remote!.ip, m.remote!.user, m.remote!.cli)
  }
}

const ssh: Run = (ctx) => {
  const { machine } = ctx
  const { values, rest } = options(ctx, 'v', 'ipl')
  const [user, host] = (rest[0] ?? usage('il manque la machine')).includes('@') ? rest[0]!.split('@') as [string, string] : [values.get('l') ?? ctx.user, rest[0]!]
  if (rest.length > 1) usage('ici, connecte-toi d’abord, puis tape tes commandes')
  const { target, ip, from } = reachSsh(ctx, host)
  if (!rest[0]!.includes('@') && !values.has('l') && !(target.win || target.ios ? user === target.user : accountsOf(target).some((a) => a.name === user))) ctx.lines.push({ text: `Sans nom devant, tu te présentes comme ${user}, inconnu là-bas. La forme complète : ssh admin@${host}`, tone: 'help' })
  const enter = (result: ShellOutput, how: string) => {
    authLog(target, `sshd[1900]: Accepted ${how} for ${user} from ${from} port 52144 ssh2`)
    connect(machine, target, ip, user, target.ios && { mode: 'user', on: [] })
    say(result, target.win ? 'Windows PowerShell sur Windows Server 2022' : target.ios ? 'Accès réservé au personnel de Quai 9. Toute connexion est enregistrée.' : 'Welcome to Ubuntu 24.04 LTS (GNU/Linux 6.8.0-45-generic x86_64)')
  }
  const exist = target.win || target.ios ? user === target.user : accountsOf(target).some((a) => a.name === user)
  const refuse = (methods: string) => fail(`${user}@${host}: Permission denied (${methods}).`)
  const login = (result: ShellOutput) => {
    const secret = values.get('i') ?? `${machine.home}/.ssh/id_ed25519`
    const key = exists(machine, ctx.user, secret)
    if (key?.type === 'file' && exist && userAllowed(target, user)) {
      // Le vrai client ignore une clé privée que d'autres peuvent lire.
      if (key.mode & 0o077) say(result, '@@@ WARNING: UNPROTECTED PRIVATE KEY FILE! @@@', `Permissions 0${(key.mode & 0o777).toString(8)} for '${secret}' are too open.`, 'This private key will be ignored.')
      else if (target.win || target.ios || trusts(target, user, publicKey(key.content, ''))) return enter(result, 'publickey')
    }
    if (sshOption(target, 'PasswordAuthentication', 'yes') === 'no') return oops(result, `${user}@${host}: Permission denied (publickey).`)
    if (!passwordAllowed(target, user)) return password(ctx, target, `${user}`, host, from, (r) => oops(r, `${user}@${host}: Permission denied (publickey,password).`), 1)
    password(ctx, target, user, host, from, (r) => enter(r, 'password'))
  }
  if (!user || !host) return refuse('publickey')
  const known = `${machine.home}/.ssh/known_hosts`
  if (exists(machine, ctx.user, known) && read(machine, ctx.user, known).includes(ip)) return login(ctx.result)
  // Première connexion : le client montre l'empreinte du serveur et demande si on lui fait confiance.
  print(ctx, [`The authenticity of host '${host} (${ip})' can't be established.`, `ED25519 key fingerprint is SHA256:${toBase64(sha256(ip)).slice(0, 43)}.`])
  const trust = (label: string) => ask(machine, label, false, (text, result) => {
    if (/^no$/i.test(text.trim())) return oops(result, 'Host key verification failed.')
    // Ni « y » ni « oui » : le vrai ssh veut le mot entier, et repose la question.
    if (!/^yes$/i.test(text.trim())) return trust('Please type \'yes\' or \'no\': ')
    makeSsh(ctx)
    write(machine, ctx.user, known, `${ip} ssh-ed25519 ${toBase64(sha256(ip)).slice(0, 43)}\n`, true)
    say(result, `Warning: Permanently added '${host}' (ED25519) to the list of known hosts.`)
    login(result)
  })
  trust('Are you sure you want to continue connecting (yes/no)? ')
}
function makeSsh({ machine, user }: Context) {
  const home = get(machine, user, machine.home)
  if (home.type === 'dir' && !home.entries['.ssh']) home.entries['.ssh'] = dir({}, user, 0o700)
}

const keygen: Run = (ctx) => {
  const { machine, user } = ctx
  options(ctx, '', 'tCfNb')
  const path = `${machine.home}/.ssh/id_ed25519`
  if (exists(machine, user, path)) fail(`${path} existe déjà : cette clé est prête`)
  makeSsh(ctx)
  const secret = `-----BEGIN OPENSSH PRIVATE KEY-----\n${toBase64(sha256(`${machine.hostname}${Math.random()}`)).slice(0, 70)}\n-----END OPENSSH PRIVATE KEY-----\n`
  write(machine, user, path, secret)
  get(machine, user, path).mode = 0o600
  write(machine, user, `${path}.pub`, `${publicKey(secret, `${user}@${machine.hostname}`)}\n`)
  print(ctx, ['Generating public/private ed25519 key pair.', `Your identification has been saved in ${path}`, `Your public key has been saved in ${path}.pub`, `The key fingerprint is: SHA256:${toBase64(sha256(secret)).slice(0, 43)}`])
}

const copyId: Run = (ctx) => {
  const { machine, user: me } = ctx
  const { rest } = options(ctx, '', 'i')
  const [user, host] = (rest[0] ?? usage('il manque utilisateur@machine')).split('@')
  if (!user || !host) return usage('il manque utilisateur@machine')
  const path = `${machine.home}/.ssh/id_ed25519.pub`
  if (!exists(machine, me, path)) fail(machine.device !== 'poste' && exists(ctx.net.hosts?.poste ?? machine, 'root', '/home/tech/.ssh/id_ed25519.pub') ? `ta clé est sur ton poste, et tu es sur ${machine.hostname}. Reviens avec : exit` : 'aucune clé publique trouvée. Crée-la avec ssh-keygen')
  const key = read(machine, me, path)
  const { target, from } = reachSsh(ctx, host)
  if (trusts(target, user, key)) return print(ctx, ['/usr/bin/ssh-copy-id: WARNING: All keys were skipped because they already exist on the remote system.'])
  if (!passwordAllowed(target, user)) return fail(`${user}@${host}: Permission denied (publickey).`)
  password(ctx, target, user, host, from, (result) => {
    const home = accountsOf(target).find((a) => a.name === user)!.home
    const folder = get(target, 'root', home)
    if (folder.type === 'dir' && !folder.entries['.ssh']) folder.entries['.ssh'] = dir({}, user, 0o700)
    write(target, user, `${home}/.ssh/authorized_keys`, key, true)
    get(target, user, `${home}/.ssh/authorized_keys`).mode = 0o600
    say(result, 'Number of key(s) added: 1', `Now try logging into the machine, with: "ssh '${user}@${host}'"`)
  })
}

// ——— Pare-feu
const NAMES: Record<string, string> = { ssh: '22/tcp', openssh: '22/tcp', http: '80/tcp', https: '443/tcp', 'nginx http': '80/tcp', 'nginx full': '80,443/tcp' }
const showRule = (r: Rule, i?: number) => {
  const to = r.port === 'any' ? 'Anywhere' : `${r.port}${r.proto === 'any' ? '' : `/${r.proto}`}`
  return `${i === undefined ? '' : `[${String(i + 1).padStart(2)}] `}${to.padEnd(27)}${`${r.action.toUpperCase()}${i === undefined ? '' : ' IN'}`.padEnd(12)}${r.from === '0.0.0.0/0' ? 'Anywhere' : r.from}`
}

function readRule(words: string[]): Rule {
  const action = words[0] as Rule['action']
  const rest = words.slice(1).filter((w) => w !== 'in')
  const service = (text: string) => NAMES[text.toLowerCase()] ?? text
  const port = (text: string) => /^(\d+(?:[,:]\d+)*)(?:\/(tcp|udp))?$/.exec(service(text)) ?? usage(`port illisible : « ${text} »`)
  if (rest.length === 1) {
    const [, number, proto = 'any'] = port(rest[0]!)
    return { action, proto, port: number!, from: '0.0.0.0/0' }
  }
  const value = (key: string) => { const at = rest.indexOf(key); return at < 0 ? undefined : rest[at + 1] }
  const from = value('from') ?? usage('il manque un port, ou from <adresse>')
  const source = from === 'any' ? '0.0.0.0/0' : isIp(from.split('/')[0]!) ? from : usage(`adresse illisible : « ${from} »`)
  const [, number = 'any', proto = value('proto') ?? 'any'] = value('port') ? port(value('port')!) : []
  return { action, proto: value('proto') ?? proto, port: number, from: source }
}
const same = (a: Rule, b: Rule) => a.action === b.action && a.port === b.port && a.proto === b.proto && a.from === b.from

const ufw: Run = (ctx) => {
  const { machine: m, args } = ctx
  needRoot(ctx, 'ERROR: You need to be root to run this script. Ajoute sudo devant')
  const on = firewallOn(m)
  const rules = rulesOf(m)
  const done = (...lines: string[]) => print(ctx, lines)
  const [verb = '', what] = args
  if (verb === 'status') {
    if (!on) return done('Status: inactive')
    const numbered = what === 'numbered'
    return done('Status: active', ...(what === 'verbose' ? ['Logging: on (low)', `Default: ${policyOf(m)} (incoming), allow (outgoing), disabled (routed)`] : []), ...(rules.length ? ['', `${numbered ? '     ' : ''}${'To'.padEnd(27)}${'Action'.padEnd(12)}From`, `${numbered ? '     ' : ''}${'--'.padEnd(27)}${'------'.padEnd(12)}----`, ...rules.map((r, i) => showRule(r, numbered ? i : undefined))] : []))
  }
  if (verb === 'enable') {
    const turnOn = (result: ShellOutput) => {
      setFirewall(m, true)
      say(result, 'Firewall is active and enabled on system startup')
    }
    // Le vrai ufw prévient quand on risque de se couper sa propre connexion.
    if (Object.hasOwn(m, 'root')) return turnOn(ctx.result)
    return ask(m, 'Command may disrupt existing ssh connections. Proceed with operation (y|n)? ', false, (text, result) => (/^y/i.test(text.trim()) ? turnOn(result) : say(result, 'Aborted')))
  }
  if (verb === 'disable') {
    setFirewall(m, false)
    return done('Firewall stopped and disabled on system startup')
  }
  if (verb === 'default') {
    if (args[2] === 'outgoing') return done(`Default outgoing policy changed to '${what}'`)
    if (what !== 'allow' && what !== 'deny') return usage('ufw default attend allow ou deny')
    setPolicy(m, what)
    return done(`Default incoming policy changed to '${what}'`, '(be sure to update your rules accordingly)')
  }
  if (verb === 'reset') {
    saveRules(m, [])
    setFirewall(m, false)
    return done('Resetting all rules to installed defaults.')
  }
  if (verb === 'reload') return done(on ? 'Firewall reloaded' : 'Firewall not enabled (skipping reload)')
  if (verb === 'delete') {
    const at = /^\d+$/.test(what ?? '') ? Number(what) - 1 : rules.findIndex((r) => same(r, readRule(args.slice(1))))
    if (!rules[at]) return fail('ERROR: Could not delete non-existent rule')
    saveRules(m, rules.filter((_, i) => i !== at))
    return done('Rule deleted')
  }
  const insert = verb === 'insert' ? Number(what) - 1 : null
  const words = insert === null ? args : args.slice(2)
  if (!['allow', 'deny', 'reject', 'limit'].includes(words[0] ?? '')) return usage('commande ufw inconnue')
  const rule = readRule(words)
  if (rules.some((r) => same(r, rule))) return done('Skipping adding existing rule')
  // Une règle sur le même port et la même source remplace la précédente, comme dans ufw.
  const kept = rules.filter((r) => !(r.port === rule.port && r.proto === rule.proto && r.from === rule.from))
  saveRules(m, insert === null ? [...kept, rule] : kept.toSpliced(insert, 0, rule))
  done(on ? 'Rule added' : 'Rules updated')
}

// ——— Services
/** Relit la configuration comme `nginx -t`. Renvoie l'erreur, ou null. */
export function nginxError(m: Machine): string | null {
  const path = '/etc/nginx/nginx.conf'
  const lines = readRoot(m, path).split('\n').map((l) => l.replace(/#.*/, '').trim())
  let depth = 0
  for (const [i, line] of lines.entries()) {
    if (!line) continue
    if (!/[;{}]$/.test(line)) return `[emerg] directive "${line.split(/\s/)[0]}" is not terminated by ";" in ${path}:${i + 1}`
    depth += line.endsWith('{') ? 1 : line === '}' ? -1 : 0
    if (depth < 0) return `[emerg] unexpected "}" in ${path}:${i + 1}`
  }
  const text = lines.join('\n')
  if (depth) return `[emerg] unexpected end of file, expecting "}" in ${path}:${lines.length}`
  const zone = text.match(/^limit_req zone=(\w+)/m)?.[1]
  if (zone && !new RegExp(`^limit_req_zone \\S+ zone=${zone}:\\d+m rate=\\d+r/[sm];`, 'm').test(text)) return `[emerg] zero size shared memory zone "${zone}"`
  return null
}

const nginx: Run = (ctx) => {
  needRoot(ctx)
  const { on } = options(ctx, 't', 's')
  if (!on.has('t')) return usage('ici, nginx sert à vérifier la configuration')
  const wrong = nginxError(ctx.machine)
  if (wrong) return fail(`${wrong}\nnginx: configuration file /etc/nginx/nginx.conf test failed`)
  print(ctx, ['nginx: the configuration file /etc/nginx/nginx.conf syntax is ok', 'nginx: configuration file /etc/nginx/nginx.conf test is successful'])
}

const systemctl: Run = (ctx) => {
  const { machine: m } = ctx
  const args = ctx.args.filter((a) => !a.startsWith('--'))
  const now = ctx.args.includes('--now')
  const [verb = '', asked] = args
  const installed = (n: string) => ['cron', 'fail2ban'].includes(n) || (n === WG && !!readRoot(m, SERVICES[WG]!.conf!)) || SERVICES[n]!.ports.some((p) => m.listens?.includes(p))
  if (verb === 'list-units' || !verb) return print(ctx, ['UNIT                 ACTIVE   DESCRIPTION', ...Object.keys(SERVICES).filter(installed).map((n) => `${`${n}.service`.padEnd(21)}${(isOn(m, n) ? 'active' : 'inactive').padEnd(9)}${SERVICES[n]!.label}`)])
  if (!asked) return usage('il manque le nom du service')
  const name = asked.replace(/\.service$/, '').replace(/^sshd$/, 'ssh')
  if (!SERVICES[name] || !installed(name)) return fail(`Unit ${asked}.service could not be found.`)
  const on = isOn(m, name)
  const enabled = m.services?.[name]?.enabled ?? true
  if (verb === 'status') {
    print(ctx, [`● ${name}.service - ${SERVICES[name]!.label}`, `     Loaded: loaded (/usr/lib/systemd/system/${name}.service; ${enabled ? 'enabled' : 'disabled'})`, `     Active: ${on ? 'active (running)' : 'inactive (dead)'}`])
    return on ? 0 : 3
  }
  if (verb === 'is-active') return print(ctx, [on ? 'active' : 'inactive'])
  if (!['start', 'stop', 'restart', 'reload', 'enable', 'disable'].includes(verb)) return usage(`action inconnue : « ${verb} »`)
  needRoot(ctx, `Failed to ${verb} ${name}.service: Access denied. Ajoute sudo devant`)
  if (name === 'nginx' && verb !== 'stop' && nginxError(m)) fail('Job for nginx.service failed. Lance sudo nginx -t pour voir l’erreur')
  if (verb === 'enable' || verb === 'disable') {
    setService(m, name, now ? verb === 'enable' : on, verb === 'enable')
    return print(ctx, [verb === 'enable' ? `Created symlink /etc/systemd/system/multi-user.target.wants/${name}.service.` : `Removed "/etc/systemd/system/multi-user.target.wants/${name}.service".`])
  }
  setService(m, name, verb !== 'stop')
}

const wg: Run = (ctx) => {
  const { machine: m, args: [verb = 'show', what] } = ctx
  if (verb === 'genkey') return print(ctx, [wgKey(`wg${Math.random()}`)])
  if (verb === 'pubkey') return print(ctx, [wgKey((ctx.stdin ?? usage('la clé privée arrive par un tube : wg genkey | wg pubkey')).join('').trim())])
  if (verb !== 'show' || (what && what !== 'wg0')) return usage('ici, wg connaît show, genkey et pubkey')
  needRoot(ctx, 'Unable to access interface wg0: Operation not permitted. Ajoute sudo devant')
  const on = tunnel(m)
  if (!on) return
  const live = inTunnel(m).map((p) => p.key)
  print(ctx, ['interface: wg0', `  public key: ${wgKey(m.hostname)}`, '  private key: (hidden)', `  listening port: ${on.port}`, ...on.peers.flatMap((p) => {
    const seen = live.includes(p.key) ? m.peers![p.key]! : null
    return ['', `peer: ${p.key}`, ...(seen ? [`  endpoint: ${seen.from}`] : []), `  allowed ips: ${p.ips || '(none)'}`, ...(seen ? [`  latest handshake: ${seen.ago}`, `  transfer: ${seen.moved}`] : [])]
  })])
}

const fail2ban: Run = (ctx) => {
  needRoot(ctx, 'Permission denied to socket: /var/run/fail2ban/fail2ban.sock (you must be root)')
  const { machine: m, args } = ctx
  const { enabled, maxretry } = jail(m)
  if (!isOn(m, 'fail2ban')) return fail('Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?')
  if (args[0] !== 'status') return usage('ici, fail2ban-client affiche seulement status')
  if (!args[1]) return print(ctx, ['Status', `|- Number of jail:\t${enabled ? 1 : 0}`, `\`- Jail list:\t${enabled ? 'sshd' : ''}`])
  if (args[1] !== 'sshd' || !enabled) return fail(`Sorry but the jail '${args[1]}' does not exist`)
  const list = banned(m)
  const total = Object.values(failures(m)).reduce((a, b) => a + b, 0)
  print(ctx, ['Status for the jail: sshd', '|- Filter', `|  |- Currently failed: ${Object.values(failures(m)).filter((n) => n < maxretry).length}`, `|  |- Total failed:     ${total}`, '|  `- File list:        /var/log/auth.log', '`- Actions', `   |- Currently banned: ${list.length}`, `   |- Total banned:     ${list.length}`, `   \`- Banned IP list:   ${list.join(' ')}`])
}

// ——— Processus et comptes
const ps: Run = (ctx) => {
  const [, down, by] = ctx.args.join(' ').match(/--sort[= ](-?)%?(cpu|mem|pid)\b/) ?? []
  const all = [...processes(ctx.machine)]
  if (by) all.sort((a, b) => (a[by as 'cpu'] - b[by as 'cpu']) * (down ? -1 : 1))
  print(ctx, [`${'USER'.padEnd(10)}${'PID'.padStart(5)} ${'%CPU'.padStart(5)} ${'%MEM'.padStart(5)} COMMAND`, ...all.map((p) => `${p.user.padEnd(10)}${String(p.pid).padStart(5)} ${p.cpu.toFixed(1).padStart(5)} ${p.mem.toFixed(1).padStart(5)} ${p.cmd}`)])
}
const kill: Run = (ctx) => {
  const { machine: m, user } = ctx
  const pids = ctx.args.filter((a) => !a.startsWith('-'))
  if (!pids.length) return usage('il manque un numéro de processus (PID)')
  for (const pid of pids) {
    const p = processes(m).find((p) => String(p.pid) === pid) ?? fail(`(${pid}) - Aucun processus de ce type`)
    if (user !== 'root' && p.user !== user) fail(`(${pid}) - Opération non permise`)
    if (!m.procs?.includes(p)) fail(`(${pid}) : c’est un service normal. Laisse-le tourner`)
    if (p.from) p.pid = -p.pid
    else m.procs!.splice(m.procs!.indexOf(p), 1)
  }
}

const crontab: Run = (ctx) => {
  const { on, values } = options(ctx, 'lre', 'u')
  const user = values.get('u') ?? ctx.user
  if (values.has('u')) needRoot(ctx, 'must be privileged to use -u')
  const path = `/var/spool/cron/crontabs/${user}`
  if (on.has('e')) {
    // crontab tourne avec les droits de root : chacun peut écrire sa propre liste.
    makeDir(ctx.machine, 'root', '/var/spool/cron/crontabs', true)
    if (!exists(ctx.machine, 'root', path)) write(ctx.machine, 'root', path, '# minute heure jour mois jour-de-la-semaine commande\n')
    Object.assign(get(ctx.machine, 'root', path), { owner: user, mode: 0o600 })
    ctx.result.edit = path
    session(ctx.machine).asRoot = path
    return
  }
  if (!exists(ctx.machine, 'root', path)) fail(`no crontab for ${user}`)
  if (on.has('r')) return remove(ctx.machine, 'root', path)
  if (!on.has('l')) return usage('-l affiche les tâches, -e les modifie, -r les supprime')
  print(ctx, toLines(readRoot(ctx.machine, path)))
}

const last: Run = (ctx) => {
  const entries = [...readRoot(ctx.machine, '/var/log/auth.log').matchAll(/^(\w+ +\d+) (\d\d:\d\d):\d\d \S+ sshd\[\d+\]: Accepted \w+ for (\S+) from (\S+)/gm)].reverse()
  print(ctx, [...entries.map(([, day, time, user, ip]) => `${user!.padEnd(9)}pts/0        ${ip!.padEnd(17)}${day} ${time}`), '', 'wtmp begins Jan  2 08:00:11'])
}

const passwd: Run = (ctx) => {
  const { machine: m } = ctx
  const { on, rest } = options(ctx, 'luS')
  const user = rest[0] ?? ctx.user
  if (rest[0] && rest[0] !== ctx.user) needRoot(ctx, 'Vous ne pouvez pas modifier ce mot de passe. Ajoute sudo devant')
  const account = accountsOf(m).find((a) => a.name === user) ?? fail(`l’utilisateur « ${user} » n’existe pas`)
  if (on.has('S')) return print(ctx, [`${user} ${account.hash.startsWith('$') ? 'P' : 'L'} 2026-01-12 0 99999 7 -1`])
  if (on.has('l') || on.has('u')) {
    setHash(m, user, on.has('l') ? `!${account.hash.replace(/^!/, '')}` : account.hash.replace(/^!/, ''))
    return print(ctx, ['passwd: password changed.'])
  }
  ask(m, 'New password: ', true, (first) => ask(m, 'Retype new password: ', true, (second, result) => {
    if (!first || first !== second) return oops(result, 'Sorry, passwords do not match.')
    setPassword(m, user, first)
    say(result, 'passwd: password updated successfully')
  }))
}
const deluser: Run = (ctx) => {
  needRoot(ctx, 'Seul root peut supprimer un compte. Ajoute sudo devant')
  const { machine: m } = ctx
  const user = ctx.args.find((a) => !a.startsWith('-')) ?? usage('il manque un nom d’utilisateur')
  const account = accountsOf(m).find((a) => a.name === user) ?? fail(`l’utilisateur « ${user} » n’existe pas`)
  // Un compte au numéro 0 est root : les vrais outils refusent, sauf si on insiste.
  if (account.uid === 0 && user !== 'root' && !ctx.args.some((a) => /^(-\w*f\w*|--force)$/.test(a))) fail(`user ${user} is currently used by process 1. Avec userdel, -f force la suppression`)
  if (user === 'root' || user === m.user || (account.uid && account.uid < 1000)) fail(`refus de supprimer « ${user} » : ce compte sert au système`)
  for (const path of ['/etc/passwd', '/etc/shadow']) write(m, 'root', path, readRoot(m, path).split('\n').filter((l) => !l.startsWith(`${user}:`)).join('\n'))
  print(ctx, [`info: Removing user \`${user}' ...`])
}
const chown: Run = (ctx) => {
  const { on, rest } = options(ctx, 'R')
  const [who, ...paths] = rest
  if (!who || !paths.length) return usage('il faut un propriétaire, puis un fichier')
  const [owner = ''] = who.split(':')
  needRoot(ctx, `modification du propriétaire de « ${paths[0]} »: Opération non permise. Ajoute sudo devant`)
  if (!accountsOf(ctx.machine).some((a) => a.name === owner)) fail(`utilisateur incorrect : « ${who} »`)
  const change = (path: string) => {
    const node = get(ctx.machine, 'root', path)
    node.owner = owner
    if (on.has('R') && node.type === 'dir') list(ctx.machine, 'root', path).forEach((n) => change(join(path, n)))
  }
  paths.forEach(change)
}

// ——— Texte et empreintes
const awk: Run = (ctx) => {
  const { values, rest } = options(ctx, '', 'F')
  const [program = '', ...paths] = rest
  const [, condition = '', action] = program.match(/^\s*([^{]*?)\s*(?:\{\s*print\s*([^}]*?)\s*;?\s*\})?\s*$/) ?? usage('ici, awk lit : awk \'{print $1}\' fichier')
  if (!condition && action === undefined) return usage('ici, awk lit : awk \'{print $1}\' fichier')
  const field = (line: string, parts: string[], text: string) => (text === '$0' ? line : text === '$NF' ? parts.at(-1) ?? '' : /^\$\(NF-\d+\)$/.test(text) ? parts.at(-1 - Number(text.slice(5, -1))) ?? '' : text.startsWith('$') ? parts[Number(text.slice(1)) - 1] ?? '' : text.replace(/^"|"$/g, ''))
  const [, left, op, right] = condition.match(/^(\$\w+|\$\(NF-\d+\))\s*(==|!=|>=|<=|>|<|~)\s*(.+)$/) ?? []
  const pattern = condition.match(/^\/(.*)\/$/)?.[1]
  if (condition && !left && pattern === undefined) return usage(`condition illisible : « ${condition} »`)
  const keeps = (line: string, parts: string[]) => {
    if (pattern !== undefined) return new RegExp(pattern).test(line)
    if (!left) return true
    const [a, b] = [field(line, parts, left), right!.trim()]
    if (op === '~') return new RegExp(b.replace(/^\/|\/$/g, '')).test(a)
    const wanted = field(line, parts, b)
    const order = !b.startsWith('"') && a !== '' && !isNaN(Number(a)) ? Number(a) - Number(wanted) : a < wanted ? -1 : a > wanted ? 1 : 0
    return { '==': order === 0, '!=': order !== 0, '>': order > 0, '<': order < 0, '>=': order >= 0, '<=': order <= 0 }[op!]!
  }
  const by = values.get('F')
  try {
    for (const { lines } of inputs(ctx, paths))
      print(ctx, lines.flatMap((line) => {
        const parts = by ? line.split(by) : line.trim().split(/\s+/)
        if (!keeps(line, parts)) return []
        return [action ? action.split(',').map((group) => (group.match(/"[^"]*"|\$\(NF-\d+\)|\$\w+/g) ?? []).map((t) => field(line, parts, t)).join('')).join(' ') : line]
      }))
  } catch (e) {
    if (e instanceof SyntaxError) return usage('motif illisible entre les barres /')
    throw e
  }
}

const sha: Run = (ctx) => {
  const { on, rest } = options(ctx, 'c')
  const sum = (path: string) => sha256(read(ctx.machine, ctx.user, path))
  if (!on.has('c')) {
    if (!rest.length && ctx.stdin) return print(ctx, [`${sha256(toText(ctx.stdin))}  -`])
    if (!rest.length) return usage('il manque un fichier')
    for (const path of rest) {
      try { print(ctx, [`${sum(path)}  ${path}`]) } catch (e) { error(ctx, `sha256sum: ${path}: ${messageOf(e)}`) }
    }
    return
  }
  let [bad, lost, seen, closed] = [0, 0, 0, false]
  for (const line of inputs(ctx, rest).flatMap((i) => i.lines)) {
    const [, hash, path] = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/) ?? []
    if (!path) continue
    seen++
    try {
      const same = sum(path) === hash
      if (!same) bad++
      print(ctx, [`${path}: ${same ? 'OK' : 'FAILED'}`])
    } catch (e) {
      lost++
      closed ||= messageOf(e) === DENIED
      print(ctx, [`${path}: FAILED open or read`])
      error(ctx, `sha256sum: ${path}: ${messageOf(e)}`)
    }
  }
  if (!seen) return fail(`${rest[0] ?? '-'}: aucune ligne ne contient d’empreinte`)
  if (lost) {
    print(ctx, [`sha256sum: WARNING: ${lost} listed file${lost > 1 ? 's' : ''} could not be read`])
    const folder = rest[0]?.match(/^(.+)\/[^/]+$/)?.[1]
    // Rien n'a été comparé : ce n'est pas la preuve d'un fichier modifié.
    ctx.lines.push({ text: closed ? 'Fichier illisible, donc pas contrôlé. Ajoute sudo devant.' : folder ? `Fichier introuvable, donc pas contrôlé. Les noms de la liste partent de son dossier : cd ${folder}` : 'Fichier introuvable, donc pas contrôlé.', tone: 'help' })
  }
  if (bad) print(ctx, [`sha256sum: WARNING: ${bad} computed checksum${bad > 1 ? 's' : ''} did NOT match`])
  return bad + lost ? 1 : 0
}
const base64: Run = (ctx) => {
  const { on, rest } = options(ctx, 'd')
  const text = toText(inputs(ctx, rest).flatMap((i) => i.lines))
  print(ctx, toLines(on.has('d') ? fromBase64(text) ?? fail('entrée invalide') : toBase64(text)))
}

/** Essaie chaque mot d'une liste contre chaque empreinte. Les mots de passe trouvés le sont vraiment. */
const john: Run = (ctx) => {
  const list = ctx.args.find((a) => a.startsWith('--wordlist='))?.slice(11)
  const path = ctx.args.find((a) => !a.startsWith('--')) ?? usage('il manque le fichier d’empreintes')
  const accounts = toLines(read(ctx.machine, ctx.user, path)).map((l) => l.split(':')).filter(([, h]) => h?.startsWith('$6$'))
  const words = list ? toLines(read(ctx.machine, ctx.user, list)) : usage('il manque --wordlist=<fichier>')
  print(ctx, [`Loaded ${accounts.length} password hash${accounts.length > 1 ? 'es' : ''} (sha512crypt)`])
  const found = accounts.flatMap(([name, hash]) => {
    const salt = hash!.split('$')[2]!
    const word = words.find((w) => hashPassword(w, salt) === hash)
    return word === undefined ? [] : [`${word.padEnd(16)} (${name})`]
  })
  print(ctx, [...found, `${found.length}g ${words.length}p DONE`, `${found.length} password${found.length > 1 ? 's' : ''} cracked, ${accounts.length - found.length} left`])
}

// ——— Chiffrement
export type Certificate = { subject: string; issuer: string; from: string; to: string }
export const certificate = (c: Certificate) => `-----BEGIN CERTIFICATE-----\n${toBase64(JSON.stringify(c)).replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n`
export const readCertificate = (text: string): Certificate | null => {
  const body = text.match(/-----BEGIN CERTIFICATE-----\n([^-]*)\n-----END/)?.[1]
  try { return JSON.parse(fromBase64(body ?? '') ?? '') as Certificate } catch { return null }
}
const openssl: Run = (ctx) => {
  const { machine, user, args } = ctx
  const [what] = args
  const value = (flag: string) => { const at = args.indexOf(flag); return at < 0 ? undefined : args[at + 1] }
  if (what === 'x509') {
    const cert = readCertificate(read(machine, user, value('-in') ?? usage('il manque -in <fichier>'))) ?? fail('Could not read certificate')
    const all = args.includes('-text')
    const shown = [(all || args.includes('-subject')) && `subject=CN = ${cert.subject}`, (all || args.includes('-issuer')) && `issuer=CN = ${cert.issuer}`, (all || args.includes('-dates') || args.includes('-startdate')) && `notBefore=${cert.from}`, (all || args.includes('-dates') || args.includes('-enddate')) && `notAfter=${cert.to}`]
    return print(ctx, shown.filter((l) => l !== false))
  }
  if (what !== 'enc') return usage('ici, openssl connaît enc et x509')
  const source = value('-in') ?? usage('il manque -in <fichier>')
  const text = read(machine, user, source)
  const out = value('-out')
  if (!args.includes('-aes-256-cbc')) return usage('il manque l’algorithme : -aes-256-cbc')
  const opening = args.includes('-d')
  const finish = (word: string, result: ShellOutput) => {
    const done = opening ? decrypt(text, word) : `${encrypt(text, word)}\n`
    if (done === null) return oops(result, 'bad decrypt : mauvais mot de passe, ou fichier abîmé')
    if (out) write(machine, user, out, done)
    else say(result, ...toLines(done))
  }
  const label = `enter AES-256-CBC ${opening ? 'decryption' : 'encryption'} password: `
  ask(machine, label, true, (word, result) => {
    if (opening) return finish(word, result)
    ask(machine, `Verifying - ${label}`, true, (again, last) => (word && word === again ? finish(word, last) : oops(last, 'Verify failure : les deux mots de passe diffèrent')))
  })
}

// ——— Lecture de fichiers spéciaux
/** Une capture : une ligne par paquet, le contenu après une tabulation. */
const tcpdump: Run = (ctx) => {
  const { on, values } = options(ctx, 'nAX', 'ric')
  const path = values.get('r') ?? usage('ici, tcpdump relit une capture : -r <fichier>')
  const lines = toLines(read(ctx.machine, ctx.user, path))
  if (lines[0] !== 'PCAP') fail('unknown file format')
  print(ctx, [`reading from file ${path}, link-type EN10MB (Ethernet)`, ...lines.slice(1).flatMap((l) => { const [head = '', ...body] = l.split('\t'); return on.has('A') ? [head, ...body.map((b) => `    ${b}`)] : [head] })])
}
/** Une photo du jeu : ses étiquettes EXIF, une par ligne, derrière l'en-tête JPEG. */
const exiftool: Run = (ctx) => {
  const wipe = ctx.args.includes('-all=')
  const path = ctx.args.find((a) => !a.startsWith('-')) ?? usage('il manque une photo')
  const lines = toLines(read(ctx.machine, ctx.user, path))
  if (!lines[0]?.startsWith('ÿØÿà')) fail(`${path} : ce n’est pas une photo`)
  if (wipe) {
    write(ctx.machine, ctx.user, path, `${lines[0]}\n`)
    return print(ctx, ['    1 image files updated'])
  }
  print(ctx, [['File Name', path.split('/').at(-1)!], ['File Type', 'JPEG'], ...lines.slice(1).map((l) => l.split('\t'))].map(([k = '', v = '']) => `${k.padEnd(32)}: ${v}`))
}

const sqlite: Run = (ctx) => {
  const { rest } = options(ctx, '')
  const [path = usage('il manque la base'), sql] = rest
  const tables = JSON.parse(read(ctx.machine, ctx.user, path).replace(/^SQLite format 3\n/, '')) as Record<string, Row[]>
  if (!sql) return usage('écris ta requête entre guillemets')
  if (sql.trim() === '.tables') return print(ctx, [Object.keys(tables).join('  ')])
  const schema = sql.trim().match(/^\.schema(?:\s+(\w+))?$/)
  if (schema) return print(ctx, Object.entries(tables).filter(([n]) => !schema[1] || n === schema[1]).map(([n, rows]) => `CREATE TABLE ${n} (${Object.entries(rows[0] ?? {}).map(([c, v]) => `${c} ${typeof v === 'number' ? 'INTEGER' : 'TEXT'}`).join(', ')});`))
  const table = sql.match(/\bFROM\s+(\w+)/i)?.[1]?.toLowerCase() ?? ''
  try {
    if (table && !Object.hasOwn(tables, table)) throw new SqlError(`no such table: ${table}`)
    const all: string[][] = []
    select(sql, table, tables[table] ?? [], [], all)
    print(ctx, all.map((r) => r.join('|')))
  } catch (e) {
    if (e instanceof SqlError) return fail(`Error: in prepare, ${e.message}`)
    throw e
  }
}

// ——— Charge
/** ApacheBench : `n` demandes d'un coup. Le site répond pour de vrai ; la limite de nginx en refuse une partie. */
const ab: Run = (ctx) => {
  const { values, rest } = options(ctx, '', 'nc')
  const url = rest[0] ?? usage('il manque l’adresse du site')
  const [n, c] = [Number(values.get('n') ?? 1), Number(values.get('c') ?? 1)]
  if (!(n >= 1 && n <= 5000 && c >= 1 && c <= n)) usage('-n : nombre de demandes, 5000 au plus. -c : combien à la fois')
  const res = request(ctx.net, ctx.machine.device, url)
  if (res.error || !res.ip) return fail(`apr_socket_connect(): ${res.error === 'dns' ? 'Name or service not known' : 'Connection refused (111)'}`)
  const m = ctx.net.devices.find((d) => d.nics.some((nic) => nic.ip === res.ip))
  const time = n / 460
  const ok = passing(m && ctx.net.hosts?.[m.id], n, time)
  print(ctx, ['This is ApacheBench, Version 2.3', `Benchmarking ${new URL(res.url).hostname} (be patient).....done`, '', `Concurrency Level:      ${c}`, `Time taken for tests:   ${time.toFixed(3)} seconds`, `Complete requests:      ${n}`, ...(ok < n ? [`Non-2xx responses:      ${n - ok}`] : []), `Requests per second:    ${(n / time).toFixed(1)} [#/sec] (mean)`])
}

// ——— Mises à jour
/** Versions installées, et versions proposées : une ligne « nom version » par paquet. */
export const INSTALLED = '/var/lib/dpkg/status'
export const OFFERED = '/var/lib/apt/lists/noble-updates'
const packages = (m: Machine, path: string) => new Map(toLines(readRoot(m, path)).map((l) => l.split(' ') as [string, string]))
/** Les paquets en retard : [nom, version installée, version proposée]. */
export const outdated = (m: Machine): [string, string, string][] => {
  const next = packages(m, OFFERED)
  return [...packages(m, INSTALLED)].flatMap(([name, version]) => (next.has(name) && next.get(name) !== version ? [[name, version, next.get(name)!]] : []))
}
const apt: Run = (ctx) => {
  const { machine: m } = ctx
  const flags = ctx.args.filter((a) => a.startsWith('-'))
  const [verb = '', ...names] = ctx.args.filter((a) => !a.startsWith('-'))
  const old = outdated(m)
  if (verb === 'list') return print(ctx, ['Listing... Done', ...(flags.includes('--upgradable') || flags.includes('--upgradeable') ? old.map(([n, was, now]) => `${n}/noble-updates ${now} amd64 [upgradable from: ${was}]`) : [...packages(m, INSTALLED)].map(([n, v]) => `${n}/noble,now ${v} amd64 [installed]`))])
  if (!['update', 'upgrade', 'full-upgrade', 'install'].includes(verb)) return usage('ici, apt connaît list, update, upgrade et install')
  needRoot(ctx, 'Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied). Ajoute sudo devant')
  if (verb === 'update') return print(ctx, ['Hit:1 http://archive.ubuntu.com/ubuntu noble-updates InRelease', 'Reading package lists... Done', old.length ? `${old.length} packages can be upgraded. Run 'apt list --upgradable' to see them.` : 'All packages are up to date.'])
  const have = packages(m, INSTALLED)
  const offered = packages(m, OFFERED)
  const lost = names.find((n) => !have.has(n) && !offered.has(n))
  if (verb === 'install' && !names.length) return usage('il manque le nom d’un paquet')
  if (lost) return fail(`Unable to locate package ${lost}`)
  const fresh = verb === 'install' ? names.filter((n) => !have.has(n)) : []
  const chosen = verb === 'install' ? old.filter(([n]) => names.includes(n)) : old
  if (!chosen.length && !fresh.length) return print(ctx, ['0 upgraded, 0 newly installed, 0 to remove.'])
  const go = () => {
    chosen.forEach(([n, , now]) => have.set(n, now))
    fresh.forEach((n) => have.set(n, offered.get(n)!))
    write(m, 'root', INSTALLED, [...have].map((p) => `${p.join(' ')}\n`).join(''))
    return [...chosen.map(([n, was, now]) => `Setting up ${n} (${now}) over (${was}) ...`), ...fresh.map((n) => `Setting up ${n} (${offered.get(n)}) ...`), `${chosen.length} upgraded, ${fresh.length} newly installed, 0 to remove.`]
  }
  if (chosen.length) print(ctx, ['The following packages will be upgraded:', `  ${chosen.map(([n]) => n).join(' ')}`])
  if (fresh.length) print(ctx, ['The following NEW packages will be installed:', `  ${fresh.join(' ')}`])
  if (flags.includes('-y')) return print(ctx, go())
  ask(m, 'Do you want to continue? [Y/n] ', false, (text, result) => (/^(y|yes|o|oui)?$/i.test(text.trim()) ? say(result, ...go()) : say(result, 'Abort.')))
}

// ——— Réseau du poste
const dhclient: Run = (ctx) => {
  needRoot(ctx)
  const { net, machine } = ctx
  const nic = deviceById(net, machine.device).nics[0]!
  const to = `on ${nic.dev} to 255.255.255.255 port 67`
  if (!net.dhcp) return print(ctx, [`DHCPREQUEST for ${nic.ip} ${to}`, `DHCPACK of ${nic.ip} from ${deviceById(net, machine.device).gateway}`, `bound to ${nic.ip} -- renewal in 3214 seconds.`])
  const { ip, server, gateway } = net.dhcp
  nic.ip = ip
  nic.prefix = 24
  deviceById(net, machine.device).gateway = gateway
  print(ctx, [`DHCPDISCOVER ${to} interval 3`, `DHCPOFFER of ${ip} from ${server}`, `DHCPREQUEST for ${ip} ${to}`, `DHCPACK of ${ip} from ${server}`, `bound to ${ip} -- renewal in 3214 seconds.`])
}
const ipcalc: Run = (ctx) => {
  const [, ip = '', bits] = ctx.args.join('/').match(/^([\d.]+)\/(\d+)$/) ?? usage('écris l’adresse et sa taille, comme 192.168.1.20/24')
  const prefix = Number(bits)
  if (!isIp(ip) || prefix > 30) return usage('adresse ou taille impossible')
  const size = 2 ** (32 - prefix)
  const base = Math.floor(toInt(ip) / size) * size
  const row = (name: string, value: string) => `${name.padEnd(11)}${value}`
  print(ctx, [row('Address:', ip), row('Netmask:', `${toIp(2 ** 32 - size)} = ${prefix}`), row('Network:', `${toIp(base)}/${prefix}`), row('HostMin:', toIp(base + 1)), row('HostMax:', toIp(base + size - 2)), row('Broadcast:', toIp(base + size - 1)), row('Hosts/Net:', String(size - 2))])
}

export const SERVER_COMMANDS: Record<string, Run> = {
  ssh, 'ssh-keygen': keygen, 'ssh-copy-id': copyId, ufw, nginx, systemctl, 'fail2ban-client': fail2ban, ps, kill, crontab, last,
  passwd, deluser, userdel: deluser, chown, wg, awk, sha256sum: sha, base64, john, openssl, tcpdump, exiftool, sqlite3: sqlite, apt, 'apt-get': apt, ab, dhclient, ipcalc,
}
/** Un pare-feu activé sans règle SSH coupe aussi celui qui l'active. */
export const cutOff = (ctx: Pick<Context, 'net' | 'machine'>) => {
  const { remote } = session(ctx.machine)
  return !!remote && (!allowed(remote.machine, deviceById(ctx.net, ctx.machine.device).nics[0]!.ip, 22) || !openPorts(ctx.net, remote.machine.device).includes(22))
}

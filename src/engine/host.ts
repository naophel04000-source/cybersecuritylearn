import type { Machine } from './machine'
import { deviceById, sameNetwork, isIp, type Network } from './network'
import { checkPassword, hashPassword, sha256, toBase64 } from './crypto'
import { messageOf, read, write } from './shell/files'

/** Ce que les fichiers et les services d'une machine changent vraiment : ports ouverts, pare-feu, comptes, SSH. */

export const readRoot = (m: Machine, path: string): string => {
  try {
    return read(m, 'root', path)
  } catch (e) {
    messageOf(e)
    return ''
  }
}
const linesOf = (text: string) => text.split('\n')

// ——— Services
type Service = { ports: number[]; process: string; label: string; conf?: string }
export const SERVICES: Record<string, Service> = {
  ssh: { ports: [22], process: 'sshd', label: 'OpenBSD Secure Shell server', conf: '/etc/ssh/sshd_config' },
  nginx: { ports: [80, 443], process: 'nginx', label: 'A high performance web server', conf: '/etc/nginx/nginx.conf' },
  vsftpd: { ports: [21], process: 'vsftpd', label: 'vsftpd FTP server' },
  telnet: { ports: [23], process: 'telnetd', label: 'Telnet server' },
  mysql: { ports: [3306], process: 'mysqld', label: 'MySQL Community Server' },
  fail2ban: { ports: [], process: 'fail2ban-server', label: 'Fail2Ban Service', conf: '/etc/fail2ban/jail.local' },
  cron: { ports: [], process: 'cron', label: 'Regular background program processing daemon' },
  'wg-quick@wg0': { ports: [], process: '', label: 'WireGuard via wg-quick(8) for wg0', conf: '/etc/wireguard/wg0.conf' },
}
export const serviceOf = (port: number) => Object.keys(SERVICES).find((s) => SERVICES[s]!.ports.includes(port))
export const isOn = (m: Machine, service: string) => m.services?.[service]?.on ?? true
/** Un service lit sa configuration au démarrage : la modifier ne change rien avant un redémarrage. */
export const loaded = (m: Machine, service: string) => m.services?.[service]?.conf ?? m.boot?.[service] ?? readRoot(m, SERVICES[service]!.conf ?? '')
export function setService(m: Machine, service: string, on: boolean, enabled?: boolean) {
  const conf = SERVICES[service]?.conf
  // Sur place : une connexion ssh partage cet objet avec la vraie machine.
  const all = (m.services ??= {})
  all[service] = { on, enabled: enabled ?? all[service]?.enabled ?? true, ...(conf && { conf: readRoot(m, conf) }) }
}

export function openPorts(net: Network, id: string): number[] {
  const m = net.hosts?.[id]
  const ports = (deviceById(net, id).ports ?? []).filter((p) => !m || !serviceOf(p) || isOn(m, serviceOf(p)!))
  return [...ports, ...(m?.procs ?? []).flatMap((p) => (p.port && p.pid > 0 ? [p.port] : []))]
}

// ——— Pare-feu (ufw)
export type Rule = { action: 'allow' | 'deny' | 'reject' | 'limit'; proto: string; port: string; from: string }
const RULES = '/etc/ufw/user.rules'
export const rulesOf = (m: Machine): Rule[] =>
  linesOf(readRoot(m, RULES)).flatMap((l) => {
    const [, action, proto = '', port = '', from = ''] = l.match(/^### tuple ### (allow|deny|reject|limit) (\S+) (\S+) \S+ \S+ (\S+) in$/) ?? []
    return action ? [{ action: action as Rule['action'], proto, port, from }] : []
  })
export const saveRules = (m: Machine, rules: Rule[]) => write(m, 'root', RULES, `*filter\n${rules.map((r) => `### tuple ### ${r.action} ${r.proto} ${r.port} 0.0.0.0/0 any ${r.from} in\n`).join('')}COMMIT\n`)
export const firewallOn = (m: Machine) => /^ENABLED=yes/m.test(readRoot(m, '/etc/ufw/ufw.conf'))
export const setFirewall = (m: Machine, on: boolean) => write(m, 'root', '/etc/ufw/ufw.conf', `ENABLED=${on ? 'yes' : 'no'}\nLOGLEVEL=low\n`)
export const policyOf = (m: Machine) => (/^DEFAULT_INPUT_POLICY="ACCEPT"/m.test(readRoot(m, '/etc/default/ufw')) ? 'allow' : 'deny')
export const setPolicy = (m: Machine, policy: 'allow' | 'deny') => write(m, 'root', '/etc/default/ufw', `DEFAULT_INPUT_POLICY="${policy === 'allow' ? 'ACCEPT' : 'DROP'}"\nDEFAULT_OUTPUT_POLICY="ACCEPT"\n`)

export const covers = (from: string, ip: string) => {
  const [base = '', prefix] = from.split('/')
  return Number(prefix ?? 32) === 0 || (isIp(base) && sameNetwork(base, ip, Number(prefix ?? 32)))
}
/** La première règle qui correspond décide ; sinon la politique par défaut. */
export function allowed(m: Machine, ip: string, port: number) {
  if (banned(m).includes(ip) && port === 22) return false
  if (!firewallOn(m)) return true
  const rule = rulesOf(m).find((r) => r.proto !== 'udp' && (r.port === 'any' || r.port.split(',').includes(String(port))) && covers(r.from, ip))
  return rule ? ['allow', 'limit'].includes(rule.action) : policyOf(m) === 'allow'
}
export const blocked = (net: Network, id: string, ip: string, port: number) => !!net.hosts?.[id] && !allowed(net.hosts[id]!, ip, port)

// ——— VPN (WireGuard)
export const WG = 'wg-quick@wg0'
/** 44 caractères, comme une vraie clé WireGuard. */
export const wgKey = (from: string) => `${toBase64((sha256(from).match(/../g) ?? []).map((x) => String.fromCharCode(33 + (parseInt(x, 16) % 90))).join('')).slice(0, 42).replace(/[+/]/g, 'x')}w=`
export type Peer = { key: string; ips: string }
/** Le tunnel tel qu'il tourne, ou tel qu'un fichier le décrit : seuls les appareils dont la clé publique est écrite peuvent entrer. */
export function tunnel(m: Machine, conf = loaded(m, WG)): { port: number; peers: Peer[] } | null {
  const text = conf.replace(/#.*/g, '')
  if (!text.trim() || !isOn(m, WG)) return null
  const value = (part: string, key: string) => part.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, 'im'))?.[1] ?? ''
  return { port: Number(value(text, 'ListenPort') || 51820), peers: text.split(/^\s*\[Peer\]/im).slice(1).map((part) => ({ key: value(part, 'PublicKey'), ips: value(part, 'AllowedIPs') })) }
}
/** Un paquet UDP passe-t-il le pare-feu ? */
export const udpOpen = (m: Machine, port: number) => !firewallOn(m) || (rulesOf(m).find((r) => r.proto !== 'tcp' && r.from === '0.0.0.0/0' && (r.port === 'any' || r.port.split(',').includes(String(port))))?.action ?? policyOf(m)) === 'allow'
/** Les appareils vraiment connectés : clé acceptée, et port joignable. */
export const inTunnel = (m: Machine) => {
  const wg = tunnel(m)
  return wg && udpOpen(m, wg.port) ? wg.peers.filter((p) => m.peers?.[p.key]) : []
}

// ——— Fail2ban
/** Valeur d'une option dans la section [sshd] (ou [DEFAULT]) de jail.local. */
export function jail(m: Machine): { enabled: boolean; maxretry: number; ignore: string[] } {
  let section = ''
  const values: Record<string, string> = {}
  for (const line of linesOf(loaded(m, 'fail2ban'))) {
    section = line.match(/^\[(\w+)\]/)?.[1] ?? section
    const [, key, value] = line.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/) ?? []
    if (key && (section === 'sshd' || (section === 'DEFAULT' && !(key in values)))) values[key] = value!
  }
  return { enabled: values.enabled === 'true', maxretry: Number(values.maxretry ?? 5), ignore: (values.ignoreip ?? '127.0.0.1/8').split(/\s+/) }
}
export const failures = (m: Machine) => {
  const count: Record<string, number> = {}
  for (const [, ip] of readRoot(m, '/var/log/auth.log').matchAll(/Failed password for .* from (\S+) port/g)) count[ip!] = (count[ip!] ?? 0) + 1
  return count
}
/** Absent du disque : pas installé, donc personne n'est banni. */
export function banned(m: Machine): string[] {
  const { enabled, maxretry, ignore } = jail(m)
  if (!isOn(m, 'fail2ban') || !enabled) return []
  return Object.entries(failures(m)).filter(([ip, n]) => n >= maxretry && !ignore.some((i) => covers(i, ip))).map(([ip]) => ip)
}

// ——— Comptes
export type Account = { name: string; uid: number; home: string; shell: string; hash: string }
export function accountsOf(m: Machine): Account[] {
  const hashes = Object.fromEntries(linesOf(readRoot(m, '/etc/shadow')).map((l) => l.split(':').slice(0, 2)))
  return linesOf(readRoot(m, '/etc/passwd')).filter(Boolean).map((l) => {
    const [name = '', , uid, , , home = '', shell = ''] = l.split(':')
    return { name, uid: Number(uid), home, shell, hash: hashes[name] ?? '' }
  })
}
export function setHash(m: Machine, user: string, hash: string) {
  const all = linesOf(readRoot(m, '/etc/shadow')).filter(Boolean)
  const line = `${user}:${hash}:20465:0:99999:7:::`
  write(m, 'root', '/etc/shadow', `${(all.some((l) => l.startsWith(`${user}:`)) ? all.map((l) => (l.startsWith(`${user}:`) ? line : l)) : [...all, line]).join('\n')}\n`)
}
export const setPassword = (m: Machine, user: string, password: string) => setHash(m, user, hashPassword(password, sha256(user + m.device).slice(0, 8)))
export const knows = (m: Machine, user: string, password: string) => checkPassword(password, accountsOf(m).find((a) => a.name === user)?.hash ?? '')

// ——— Noms
/** Adresse écrite à la main dans /etc/hosts : elle passe avant le DNS. */
export function fromHosts(m: Machine | undefined, host: string): string | null {
  for (const line of m ? linesOf(readRoot(m, '/etc/hosts')) : []) {
    const [ip = '', ...names] = line.replace(/#.*/, '').trim().split(/\s+/)
    if (isIp(ip) && names.some((n) => n.toLowerCase() === host.toLowerCase())) return ip
  }
  return null
}

// ——— SSH
/** La première valeur rencontrée gagne, comme dans le vrai sshd. */
export function sshOption(m: Machine, name: string, fallback: string, text = loaded(m, 'ssh')) {
  return text.match(new RegExp(`^\\s*${name}\\s+(.+?)\\s*$`, 'im'))?.[1]?.toLowerCase() ?? fallback
}
export const publicKey = (secret: string, comment: string) => `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI${toBase64(sha256(secret)).slice(0, 43)} ${comment}`
export const trusts = (m: Machine, user: string, key: string) => {
  const home = accountsOf(m).find((a) => a.name === user)?.home
  return linesOf(readRoot(m, `${home}/.ssh/authorized_keys`)).some((l) => !l.startsWith('#') && l.split(' ')[1] === key.split(' ')[1])
}
/** Peut-on essayer un mot de passe pour ce compte ? */
export function passwordAllowed(m: Machine, user: string) {
  const root = sshOption(m, 'PermitRootLogin', 'prohibit-password')
  return sshOption(m, 'PasswordAuthentication', 'yes') !== 'no' && userAllowed(m, user) && (user !== 'root' || root === 'yes')
}
export function userAllowed(m: Machine, user: string) {
  const only = sshOption(m, 'AllowUsers', '')
  return (!only || only.split(/\s+/).includes(user.toLowerCase())) && (user !== 'root' || sshOption(m, 'PermitRootLogin', 'prohibit-password') !== 'no')
}

/** Le jour du scénario : tout le jeu se passe le 12 janvier 2026, à l'heure qu'il est vraiment. */
export function now() {
  const at = new Date()
  at.setFullYear(2026, 0, 12)
  return at
}
export function authLog(m: Machine, text: string) {
  const at = now()
  const time = [at.getHours(), at.getMinutes(), at.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':')
  try {
    write(m, 'root', '/var/log/auth.log', `Jan 12 ${time} ${m.hostname} ${text}\n`, true)
  } catch (e) {
    messageOf(e)
  }
}

// ——— Limite de débit (nginx)
/** Ce que `limit_req` laisse passer : un débit par seconde, et une réserve pour les rafales. */
export function limitOf(m: Machine): { rate: number; burst: number } | null {
  const text = loaded(m, 'nginx').replace(/#.*/g, '')
  const [, zone, burst] = text.match(/\blimit_req\s+zone=(\w+)(?:\s+burst=(\d+))?/) ?? []
  const [, count, unit] = zone ? text.match(new RegExp(`limit_req_zone\\s+\\S+\\s+zone=${zone}:\\S+\\s+rate=(\\d+)r/([sm])`)) ?? [] : []
  return count ? { rate: Number(count) / (unit === 'm' ? 60 : 1), burst: Number(burst ?? 0) } : null
}

/** Sur `n` demandes en `time` secondes : une passe, puis la réserve, puis une à chaque fois que le débit l'autorise. */
export const passing = (m: Machine | undefined, n: number, time: number) => {
  const limit = m && limitOf(m)
  return limit ? Math.min(n, 1 + limit.burst + Math.floor(limit.rate * time)) : n
}
const CAPACITY = 500
/** Trop de demandes arrivent jusqu'à nginx : le pare-feu et la limite de débit en arrêtent, ou pas. */
export function swamped(net: Network, id: string) {
  const m = net.hosts?.[id]
  if (!m || !net.flood) return false
  const { from, rate } = net.flood
  return from.filter((ip) => allowed(m, ip, 80)).length * Math.min(rate, limitOf(m)?.rate ?? rate) > CAPACITY
}

// ——— Processus
export type Proc = { pid: number; user: string; cpu: number; mem: number; cmd: string; /** Fichier cron qui le relance. */ from?: string; port?: number; /** Machine à laquelle il est connecté, « ip:port ». */ to?: string }
export function processes(m: Machine): Proc[] {
  const base: Proc[] = [
    { pid: 1, user: 'root', cpu: 0, mem: 0.6, cmd: '/sbin/init' },
    ...Object.entries(SERVICES).filter(([name]) => m.device === 'serveur' && isOn(m, name) && (name === 'cron' || SERVICES[name]!.ports.some((p) => m.listens?.includes(p)) || (name === 'fail2ban' && jail(m).enabled)))
      .map(([name, s], i) => ({ pid: 702 + i * 31, user: name === 'nginx' ? 'www-data' : 'root', cpu: 0.1, mem: 0.8, cmd: name === 'nginx' ? 'nginx: worker process' : `/usr/sbin/${s.process}` })),
  ]
  return [...base, ...(m.procs ?? []).filter((p) => p.pid > 0)].sort((a, b) => a.pid - b.pid)
}
/** Ce que cron fait chaque minute : relancer ce que ses fichiers demandent. Un processus arrêté attend avec un numéro négatif. */
export function tick(m: Machine) {
  for (const p of m.procs ?? []) if (p.pid <= 0 && isOn(m, 'cron') && p.from && readRoot(m, p.from).split('\n').some((l) => !l.startsWith('#') && l.includes(p.cmd.split(' ')[0]!))) p.pid = 41 - p.pid
}

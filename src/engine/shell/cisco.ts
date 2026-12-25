import type { Machine, ShellOutput } from '../machine'
import { isIp, type Network } from '../network'
import { aceText, dotted, hits, intrude, live, long, plugged, running, save, short, spread, UPLINK, type Ace, type Port, type Range, type Switch } from '../switch'
import { run as network } from '../terminal'
import { ask } from './context'
import { fail, messageOf } from './files'

/** La ligne de commande d'un switch, à la manière de Cisco IOS : un mode par niveau de réglage. */
export type Mode = 'user' | 'priv' | 'config' | 'vlan' | 'if' | 'svi' | 'acl'
export type Cli = { mode: Mode; /** Ce qu'on règle : des ports, un VLAN ou une ACL. */ on: string[] }
type Ctx = { m: Machine; s: Switch; cli: Cli; net: Network; result: ShellOutput }
/** Le motif : des mots abrégeables, `<x>` pour une valeur, `<x…>` pour tout le reste de la ligne. */
type Cmd = [pattern: string, about: string, run: (c: Ctx, args: string[]) => void]

const say = (c: Ctx, ...lines: string[]) => lines.forEach((text) => c.result.lines.push({ text }))
const help = (c: Ctx, text: string) => void c.result.lines.push({ text, tone: 'help' })
const enter = (c: Ctx, mode: Mode, on: string[] = []) => void Object.assign(c.cli, { mode, on })
const ports = (c: Ctx) => c.s.ports.filter((p) => c.cli.on.includes(String(p.id)))
const each = (c: Ctx, change: (p: Port) => void) => ports(c).forEach(change)

const vlanId = (text: string) => (/^\d+$/.test(text) && Number(text) > 0 && Number(text) < 1002 ? Number(text) : fail(`% Bad VLAN list : « ${text} ». Un numéro entre 1 et 1001`))
const vlanList = (text: string) => text.split(',').flatMap((part) => { const [a, b = a] = part.split('-').map(vlanId); return Array.from({ length: Math.max(0, b! - a!) + 1 }, (_, i) => a! + i) })
const portIds = (c: Ctx, text: string) => text.split(',').flatMap((part) => {
  const [, a, b = a] = part.match(/^g[a-z]*0\/(\d+)(?:-(?:g[a-z]*0\/)?(\d+))?$/i) ?? fail(`% Invalid interface : « ${part} ». Une prise s’écrit gi0/1`)
  const found = c.s.ports.filter((p) => p.id >= Number(a) && p.id <= Number(b))
  return found.length ? found.map((p) => String(p.id)) : fail(`% Invalid interface : ce switch va de gi0/1 à gi0/${UPLINK}`)
})

function readAce(words: string[], seq: number): Ace {
  const [action = '', proto = '', ...rest] = words
  const range = (): Range => {
    const first = rest.shift() ?? fail('% Incomplete command. Il faut une source, puis une destination')
    if (first === 'any') return ['0.0.0.0', '255.255.255.255']
    if (first === 'host') return [checked(rest.shift()), '0.0.0.0']
    return [checked(first), checked(rest.shift(), 'il manque le masque inversé, comme 0.0.0.255')]
  }
  const checked = (ip: string | undefined, missing = 'adresse illisible') => (ip && isIp(ip) ? ip : fail(`% Invalid input : ${ip ? `« ${ip} » n’est pas une adresse` : missing}`))
  if (!['ip', 'tcp', 'udp', 'icmp'].includes(proto)) fail('% Invalid input : après permit ou deny, écris ip, tcp, udp ou icmp')
  const [from, to] = [range(), range()]
  const port = rest[0] === 'eq' ? rest[1] ?? fail('% Incomplete command. Il manque le port après eq') : undefined
  if (rest.length > (port ? 2 : 0)) fail(`% Invalid input : « ${rest.at(-1)} » est en trop`)
  return { seq, action: action as Ace['action'], proto, from, to, ...(port && { port }) }
}
const addAce = (c: Ctx, words: string[], seq?: number) => {
  const acl = c.s.acls[c.cli.on[0]!]!
  const ace = readAce(words, seq ?? (acl.at(-1)?.seq ?? 0) + 10)
  c.s.acls[c.cli.on[0]!] = [...acl.filter((e) => e.seq !== ace.seq), ace].sort((a, b) => a.seq - b.seq)
}

const saved = (c: Ctx) => { save(c.m); say(c, 'Building configuration...', '[OK]') }
/** Quitter la configuration : c'est là que la vie du réseau reprend, visiteurs compris. */
const leave = (c: Ctx, mode: Mode = 'priv') => {
  enter(c, mode)
  if (mode !== 'priv') return
  for (const p of intrude(c.s)) say(c, `%PORT_SECURITY-2-PSECURE_VIOLATION: Security violation occurred, caused by MAC address ${dotted(p.mac!)} on port ${long(p)}.`, `%PM-4-ERR_DISABLE: psecure-violation error detected on ${short(p)}, putting ${short(p)} in err-disable state`)
}
const state = (p: Port) => (p.off ? 'disabled' : p.err ? 'err-disabled' : plugged(p) ? 'connected' : 'notconnect')

const SHOW: Cmd[] = [
  ['show interfaces status', 'l’état de chaque prise', (c) => say(c, 'Port      Name               Status       Vlan   Speed', ...c.s.ports.map((p) => `${short(p).padEnd(10)}${p.description.slice(0, 18).padEnd(19)}${state(p).padEnd(13)}${(p.mode === 'trunk' ? 'trunk' : String(p.vlan)).padEnd(7)}${plugged(p) ? 'a-1000' : 'auto'}`))],
  ['show interfaces trunk', 'les liens qui portent plusieurs VLAN', (c) => {
    const trunks = c.s.ports.filter((p) => p.mode === 'trunk' && live(p))
    if (trunks.length) say(c, 'Port        Mode   Encapsulation  Status     Native vlan', ...trunks.map((p) => `${short(p).padEnd(12)}on     802.1q         trunking   1`), '', 'Port        Vlans allowed on trunk', ...trunks.map((p) => `${short(p).padEnd(12)}${p.carries ? spread(p.carries) : '1-4094'}`), '', 'Port        Vlans allowed and active', ...trunks.map((p) => `${short(p).padEnd(12)}${spread(Object.keys(c.s.vlans).map(Number).filter((v) => p.carries?.includes(v) ?? true)) || 'none'}`))
  }],
  ['show vlan brief', 'les VLAN et leurs prises', (c) => say(c, 'VLAN Name                 Status    Ports', '---- -------------------- --------- -----------------------------', ...Object.entries(c.s.vlans).map(([id, name]) => `${id.padEnd(5)}${name.padEnd(21)}active    ${c.s.ports.filter((p) => p.mode !== 'trunk' && p.vlan === Number(id)).map(short).join(', ')}`.trimEnd()))],
  ['show mac address-table', 'quelle adresse MAC est sur quelle prise', (c) => say(c, 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----', ...c.s.ports.filter((p) => p.mac && live(p)).map((p) => `${String(p.vlan).padStart(4)}    ${dotted(p.mac!)}    ${p.secure?.on ? 'STATIC ' : 'DYNAMIC'}     ${short(p)}`))],
  ['show port-security', 'les prises protégées', (c) => say(c, 'Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action', '---------------------------------------------------------------------------', ...c.s.ports.filter((p) => p.secure?.on).map((p) => `${short(p).padStart(11)}${String(p.secure!.max).padStart(15)}${String(p.secure!.macs.length).padStart(13)}${String(p.err ? 1 : 0).padStart(19)}${'Shutdown'.padStart(17)}`))],
  ['show port-security interface <prise>', 'le détail d’une prise protégée', (c, [text]) => {
    const p = c.s.ports.find((x) => String(x.id) === portIds(c, text!)[0])!
    say(c, ...([['Port Security', p.secure?.on ? 'Enabled' : 'Disabled'], ['Port Status', p.err ? 'Secure-shutdown' : p.secure?.on ? 'Secure-up' : 'Secure-down'], ['Violation Mode', 'Shutdown'], ['Maximum MAC Addresses', p.secure?.max ?? 1], ['Sticky MAC Addresses', p.secure?.sticky ? p.secure.macs.length : 0], ['Last Source Address:Vlan', p.mac ? `${dotted(p.mac)}:${p.vlan}` : '0000.0000.0000:0'], ['Security Violation Count', p.err ? 1 : 0]] as const).map(([k, v]) => `${k.padEnd(27)}: ${v}`))
  }],
  ['show ip access-lists', 'les règles de filtrage et leurs compteurs', (c) => Object.entries(c.s.acls).forEach(([name, acl]) => say(c, `Extended IP access list ${name}`, ...acl.map((e) => { const n = hits(c.s, name, e); return `    ${aceText(e)}${n ? ` (${n} matches)` : ''}` })))],
  ['show running-config', 'les réglages en cours', (c) => say(c, 'Building configuration...', '', 'Current configuration :', ...running(c.m))],
  ['show startup-config', 'les réglages enregistrés', (c) => say(c, ...c.s.saved.split('\n'))],
  ['show version', 'le modèle et le système', (c) => say(c, 'Cisco IOS Software, C2960X Software, Version 15.2(7)E', `${c.m.hostname} uptime is 41 days, 6 hours, 12 minutes`, `${UPLINK} Gigabit Ethernet interfaces`)],
]
const PING: Cmd = ['ping <adresse>', 'cette adresse répond-elle ?', (c, [ip]) => { const { ping } = network(c.net, c.m.device, `ping ${ip}`); if (!ping) fail(`% Unrecognized host or address : « ${ip} »`); say(c, `Sending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:`, ping!.ok ? '!!!!!' : '.....', `Success rate is ${ping!.ok ? 100 : 0} percent (${ping!.ok ? 5 : 0}/5)`) }]
const quit: Cmd[1] = 'ferme la connexion'
const close = (c: Ctx) => { c.result.exit = true }
const CONFIG: Cmd[] = [
  ['vlan <numéro>', 'crée un VLAN, ou l’ouvre', (c, [id]) => { const n = vlanId(id!); c.s.vlans[n] ??= `VLAN${String(n).padStart(4, '0')}`; enter(c, 'vlan', [String(n)]) }],
  ['no vlan <numéro>', 'supprime un VLAN', (c, [id]) => { if (vlanId(id!) === 1) fail('% Default VLAN 1 may not be deleted.'); delete c.s.vlans[id!] }],
  ['interface vlan <numéro>', 'l’adresse du switch dans un VLAN', (c, [id]) => { c.s.svis[vlanId(id!)] ??= { ip: '', mask: '' }; enter(c, 'svi', [id!]) }],
  ['interface range <prises>', 'règle plusieurs prises à la fois', (c, [text]) => enter(c, 'if', portIds(c, text!))],
  ['interface <prise>', 'règle une prise', (c, [text]) => { if (/^v/i.test(text!)) fail('% Incomplete command. Le numéro du VLAN se sépare d’une espace : interface vlan 20'); enter(c, 'if', portIds(c, text!).slice(0, 1)) }],
  ['ip access-list extended <nom>', 'ouvre une liste de règles', (c, [name]) => { c.s.acls[name!] ??= []; enter(c, 'acl', [name!]) }],
  ['no ip access-list extended <nom>', 'supprime une liste de règles', (c, [name]) => { delete c.s.acls[name!]; for (const v of Object.values(c.s.svis)) if (v.acl === name) v.acl = undefined }],
  ['hostname <nom>', 'renomme le switch', (c, [name]) => {
    // Le vrai appareil, derrière cette connexion : son nom doit rester après exit.
    let real = c.m
    while (!Object.hasOwn(real, 'ios')) real = Object.getPrototypeOf(real) as Machine
    real.hostname = name!
  }],
  ['do <commande…>', 'lance une commande de lecture sans quitter la configuration', (c, [line]) => dispatch(c, line!, 'priv')],
  ['exit', 'remonte d’un cran', (c) => leave(c, c.cli.mode === 'config' ? 'priv' : 'config')],
  ['end', 'quitte la configuration', (c) => leave(c)],
]
const security = (p: Port) => (p.secure ??= { on: false, max: 1, sticky: false, macs: [] })
const learn = (p: Port) => { const { secure: x } = p; if (x?.on && p.mac && !x.macs.includes(p.mac) && x.macs.length < x.max) x.macs.push(p.mac) }
const allow = (c: Ctx, change: (now: number[]) => number[]) => each(c, (p) => { p.carries = change(p.carries ?? []) })

const COMMANDS: Record<Mode, Cmd[]> = {
  user: [['enable', 'passe en mode administrateur', (c) => enter(c, 'priv')], ...SHOW.filter(([p]) => !/config|access-lists|port-security/.test(p)), PING, ['exit', quit, close]],
  priv: [
    ['configure terminal', 'ouvre les réglages', (c) => { say(c, 'Enter configuration commands, one per line.  End with CNTL/Z.'); enter(c, 'config') }],
    ...SHOW,
    ['copy running-config startup-config', 'enregistre les réglages', (c) => { say(c, 'Destination filename [startup-config]?'); ask(c.m, 'Entrée pour confirmer : ', false, (_, result) => saved({ ...c, result })) }],
    ['write memory', 'enregistre les réglages, en plus court', saved],
    PING,
    ['enable', 'tu y es déjà', () => {}],
    ['disable', 'revient au mode simple', (c) => enter(c, 'user')],
    ['exit', quit, close],
  ],
  config: CONFIG,
  vlan: [['name <nom>', 'nomme ce VLAN', (c, [name]) => { c.s.vlans[c.cli.on[0]!] = name! }], ...CONFIG],
  if: [
    ['switchport mode access', 'une prise pour un seul appareil', (c) => each(c, (p) => { p.mode = 'access' })],
    ['switchport mode trunk', 'un lien vers un autre switch', (c) => each(c, (p) => { p.mode = 'trunk' })],
    ['switchport access vlan <numéro>', 'range la prise dans un VLAN', (c, [id]) => { const n = vlanId(id!); if (!c.s.vlans[n]) { say(c, `% Access VLAN does not exist. Creating vlan ${n}`); c.s.vlans[n] = `VLAN${String(n).padStart(4, '0')}` } each(c, (p) => { p.vlan = n }) }],
    ['no switchport access vlan', 'remet la prise dans le VLAN 1', (c) => each(c, (p) => { p.vlan = 1 })],
    ['switchport trunk allowed vlan add <liste>', 'ajoute des VLAN au lien', (c, [list]) => allow(c, (now) => [...now, ...vlanList(list!)])],
    ['switchport trunk allowed vlan remove <liste>', 'retire des VLAN du lien', (c, [list]) => allow(c, (now) => now.filter((v) => !vlanList(list!).includes(v)))],
    ['switchport trunk allowed vlan <liste>', 'les seuls VLAN qui passent', (c, [list]) => (list === 'all' ? each(c, (p) => { p.carries = undefined }) : allow(c, () => vlanList(list!)))],
    ['switchport port-security', 'allume la protection de la prise', (c) => each(c, (p) => { if (p.mode !== 'access') return fail(`Command rejected: ${long(p)} is a dynamic port. D’abord : switchport mode access`); security(p).on = true; learn(p) })],
    ['no switchport port-security', 'éteint la protection', (c) => each(c, (p) => { security(p).on = false })],
    ['switchport port-security maximum <nombre>', 'combien d’appareils la prise accepte', (c, [n]) => each(c, (p) => { security(p).max = /^\d+$/.test(n!) && Number(n) > 0 ? Number(n) : fail(`% Invalid input : « ${n} » n’est pas un nombre`) })],
    ['switchport port-security mac-address sticky', 'retient l’adresse du premier appareil', (c) => each(c, (p) => { security(p).sticky = true; learn(p) })],
    ['switchport port-security violation shutdown', 'coupe la prise si un inconnu arrive', () => {}],
    ['shutdown', 'éteint la prise', (c) => each(c, (p) => { Object.assign(p, { off: true, err: undefined }); say(c, `%LINK-5-CHANGED: Interface ${long(p)}, changed state to administratively down`) })],
    ['no shutdown', 'rallume la prise', (c) => each(c, (p) => {
      if (p.err) return help(c, 'Prise coupée par une alerte : tape shutdown, puis no shutdown.')
      // Le temps d'éteindre et de rallumer, l'inconnu est parti et l'appareil habituel est revenu.
      if (p.off && p.secure?.on && p.mac && !p.secure.macs.includes(p.mac)) p.mac = p.secure.macs[0]
      p.off = false
    })],
    ['description <texte…>', 'une étiquette pour s’y retrouver', (c, [text]) => each(c, (p) => { p.description = text! })],
    ['no description', 'retire l’étiquette', (c) => each(c, (p) => { p.description = '' })],
    ...CONFIG,
  ],
  svi: [
    ['ip address <adresse> <masque>', 'l’adresse du switch dans ce VLAN', (c, [ip, mask]) => { if (!isIp(ip!) || !isIp(mask!)) fail('% Invalid input : une adresse, puis un masque'); Object.assign(c.s.svis[c.cli.on[0]!]!, { ip, mask }) }],
    ['ip access-group <nom> in', 'pose une liste de règles sur ce VLAN', (c, [name]) => { c.s.svis[c.cli.on[0]!]!.acl = name; if (!c.s.acls[name!]) help(c, `La liste « ${name} » n’existe pas encore : rien n’est filtré.`) }],
    ['no ip access-group <nom> in', 'retire la liste de règles', (c) => { c.s.svis[c.cli.on[0]!]!.acl = undefined }],
    ['no shutdown', 'allume l’interface', () => {}],
    ...CONFIG,
  ],
  acl: [
    ['permit <règle…>', 'laisse passer', (c, [text]) => addAce(c, ['permit', ...text!.split(/\s+/)])],
    ['deny <règle…>', 'bloque', (c, [text]) => addAce(c, ['deny', ...text!.split(/\s+/)])],
    ['no <numéro>', 'supprime une ligne', (c, [seq]) => { const name = c.cli.on[0]!; if (!c.s.acls[name]!.some((e) => e.seq === Number(seq))) fail(`% Aucune ligne ${seq}. Les numéros se lisent avec : do show ip access-lists`); c.s.acls[name] = c.s.acls[name]!.filter((e) => e.seq !== Number(seq)) }],
    ['<numéro> <règle…>', 'écrit une ligne à une place précise', (c, [seq, text]) => { const words = text!.split(/\s+/); if (!/^\d+$/.test(seq!) || !['permit', 'deny'].includes(words[0]!)) fail('% Invalid input : une ligne commence par permit ou deny'); addAce(c, words, Number(seq)) }],
    ...CONFIG,
  ],
}

// ——— Comprendre une ligne, même abrégée
type Match = { cmd: Cmd; args: string[] } | { error: 'invalid' | 'ambiguous' | 'incomplete'; at: number }
const isValue = (word: string) => word.startsWith('<')
const isRest = (word: string) => word.endsWith('…>')

function match(line: string, commands: Cmd[]): Match {
  const typed = [...line.matchAll(/\S+/g)].map((x) => ({ text: x[0], at: x.index }))
  let left = commands.map((cmd) => ({ cmd, words: cmd[0].split(' ') }))
  for (const [i, { text, at }] of typed.entries()) {
    const fits = left.filter(({ words }) => words[i] !== undefined && (isValue(words[i]!) || words[i]!.startsWith(text.toLowerCase())))
    const literal = fits.filter(({ words }) => !isValue(words[i]!))
    const exact = literal.filter(({ words }) => words[i] === text.toLowerCase())
    // Un mot de la langue du switch passe avant une valeur libre.
    left = exact.length ? exact : literal.length ? literal : fits
    if (!left.length) return { error: 'invalid', at }
    if (new Set(left.map(({ words }) => (isValue(words[i]!) ? '' : words[i]))).size > 1) return { error: 'ambiguous', at }
    const rest = left.find(({ words }) => isRest(words[i]!))
    if (rest) return { cmd: rest.cmd, args: [...rest.words.slice(0, i).flatMap((w, j) => (isValue(w) ? [typed[j]!.text] : [])), line.slice(at).trim()] }
  }
  const whole = left.find(({ words }) => words.length === typed.length)
  if (!whole) return { error: 'incomplete', at: line.length }
  return { cmd: whole.cmd, args: whole.words.flatMap((w, j) => (isValue(w) ? [typed[j]!.text] : [])) }
}

/** « gi 0/3 », « gi0/6 - 7 » : on recolle ce que Cisco accepte séparé. */
const glue = (line: string) => line.replace(/\b(g[a-z]*)\s+(0\/\d)/gi, '$1$2').replace(/(0\/\d+)\s*([-,])\s*(?=g|\d)/gi, '$1$2')

const WHERE: Record<Mode, string> = {
  user: 'Tape exit.', priv: 'Cette commande se tape hors des réglages. Tape end, ou mets do devant.', config: 'D’abord : configure terminal', vlan: 'D’abord, ouvre un VLAN : vlan 20', if: 'D’abord, choisis une prise : interface gi0/1', svi: 'D’abord : interface vlan 20', acl: 'D’abord, ouvre une liste : ip access-list extended NOM',
}
const INSIDE: Mode[] = ['config', 'vlan', 'if', 'svi', 'acl']

function dispatch(c: Ctx, line: string, mode: Mode, shift = 0) {
  const found = match(line, COMMANDS[mode])
  if ('cmd' in found) return found.cmd[2](c, found.args)
  if (found.error === 'ambiguous') { say(c, `% Ambiguous command:  "${line.trim()}"`); return help(c, 'Plusieurs commandes commencent ainsi. Écris une ou deux lettres de plus.') }
  if (found.error === 'incomplete') { say(c, '% Incomplete command.'); return help(c, `La suite possible : ${next(line, COMMANDS[mode]).map(([w]) => w).join(', ')}`) }
  const others = (['priv', 'config', 'if', 'vlan', 'svi', 'acl'] as Mode[]).filter((m) => m !== mode && 'cmd' in match(line, COMMANDS[m]))
  const [other] = others
  c.result.lines.push({ text: `${' '.repeat(shift + found.at)}^` }, { text: "% Invalid input detected at '^' marker.", tone: 'error' })
  if (!other) return help(c, /^(ls|cd|cat|sudo|nano|grep|ip a|ifconfig)\b/i.test(line.trim()) ? 'Ici, c’est un switch, pas Linux. Tape ? pour voir les commandes.' : 'Tape ? pour voir ce qui est possible ici.')
  help(c, mode === 'user' ? 'D’abord : enable' : other === 'priv' && INSIDE.includes(mode) ? WHERE.priv : mode === 'priv' && other !== 'config' ? `${WHERE.config}, puis ${WHERE[other].replace(/^.*: /, '')}` : WHERE[other])
}

/** Les mots possibles ensuite : ce que montre « ? ». */
function next(line: string, commands: Cmd[]): [string, string][] {
  const typed = line.trim().split(/\s+/).filter(Boolean)
  const left = commands.map(([p, about]) => ({ words: p.split(' '), about })).filter(({ words }) => words.length > typed.length && typed.every((t, i) => isValue(words[i]!) || words[i]!.startsWith(t.toLowerCase())))
  const words = [...new Set(left.map((l) => l.words[typed.length]!))]
  return words.map((w) => { const own = left.filter((l) => l.words[typed.length] === w); return [w, own.length === 1 ? own[0]!.about : ''] })
}

const SIGN: Record<Mode, string> = { user: '>', priv: '#', config: '(config)#', vlan: '(config-vlan)#', if: '(config-if)#', svi: '(config-if)#', acl: '(config-ext-nacl)#' }
const cliOf = (m: Machine) => (m.cli ??= { mode: 'user', on: [] })
export const iosPrompt = (m: Machine) => `${m.hostname}${SIGN[cliOf(m).mode].replace('-if)', cliOf(m).on.length > 1 ? '-if-range)' : '-if)')}`

export function cisco(m: Machine, net: Network, input: string, result: ShellOutput) {
  if (!input.trim()) return
  m.history.push(input.trim())
  const c: Ctx = { m, s: m.ios!, cli: cliOf(m), net, result }
  const line = glue(input.replace(/\s*!.*$/, ''))
  if (line.trim() === 'clear') return void Object.assign(result, { clear: true })
  if (line.trimEnd().endsWith('?')) {
    const start = line.trimEnd().slice(0, -1)
    const partial = /\S$/.test(start) ? start.match(/\S+$/)![0] : ''
    const list = next(start.slice(0, start.length - partial.length), COMMANDS[c.cli.mode]).filter(([w]) => w.startsWith(partial.toLowerCase()))
    return list.length ? say(c, ...list.map(([w, about]) => `  ${w.padEnd(20)}${about}`.trimEnd())) : say(c, '  <cr>')
  }
  try {
    dispatch(c, line, c.cli.mode, iosPrompt(m).length)
  } catch (e) {
    result.lines.push({ text: messageOf(e), tone: 'error' })
  }
}

export function iosComplete(m: Machine, input: string): { value: string; options: string[] } {
  const partial = input.match(/\S*$/)![0]
  const start = input.slice(0, input.length - partial.length)
  const { mode } = cliOf(m)
  const [, before = '', commands = COMMANDS[mode]] = INSIDE.includes(mode) && /^do\s/.test(start) ? [, start.replace(/^do\s+/, ''), COMMANDS.priv] as const : [, start]
  const words = next(before, commands).map(([w]) => w).filter((w) => !isValue(w) && w.startsWith(partial.toLowerCase()))
  if (!words.length || !partial) return { value: input, options: partial ? [] : words }
  let common = words[0]!
  for (const w of words) while (!w.startsWith(common)) common = common.slice(0, -1)
  return { value: start + common + (words.length > 1 ? '' : ' '), options: words.length > 1 ? words : [] }
}

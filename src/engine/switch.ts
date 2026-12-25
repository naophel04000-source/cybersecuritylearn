import type { Machine } from './machine'
import { deviceById, toInt, type Network } from './network'
import { dir } from './shell/files'

/** Une ligne d'ACL. Adresse et masque inversé : un bit à 0 doit être pareil, un bit à 1 est libre. */
export type Range = [ip: string, wild: string]
export type Ace = { seq: number; action: 'permit' | 'deny'; proto: string; from: Range; to: Range; port?: string }
export type Port = {
  id: number
  description: string
  /** Appareil du plan au bout du câble, et son adresse MAC. */
  device?: string
  mac?: string
  mode: 'dynamic' | 'access' | 'trunk'
  vlan: number
  /** VLAN qu'un trunk laisse passer. Absent : tous. */
  carries?: number[]
  off?: boolean
  /** Coupé par le switch lui-même après une violation. */
  err?: boolean
  secure?: { on: boolean; max: number; sticky: boolean; macs: string[] }
  /** Appareil que quelqu'un branchera ici dès que le port sera protégé. */
  visitor?: string
}
export type Switch = {
  vlans: Record<string, string>
  ports: Port[]
  acls: Record<string, Ace[]>
  svis: Record<string, { ip: string; mask: string; acl?: string }>
  /** Ce qui reviendra après une coupure de courant. */
  saved: string
  /** VLAN des appareils branchés sur le switch central, derrière le port 8. Par défaut : 1. */
  far: Record<string, number>
  /** Ce que les visiteurs essaient de joindre : de quoi remplir les compteurs des ACL. */
  traffic: { from: string; to: string; count: number }[]
}

export const UPLINK = 8
export const short = (p: Port) => `Gi0/${p.id}`
export const long = (p: Port) => `GigabitEthernet0/${p.id}`
/** 02:00:5e:00:09:97 s'écrit 0200.5e00.0997 sur un switch Cisco. */
export const dotted = (mac: string) => mac.replace(/:/g, '').replace(/(....)(?=.)/g, '$1.')
export const live = (p: Port) => !p.off && !p.err
export const plugged = (p: Port) => live(p) && !!(p.mac || p.id === UPLINK)
export const portOf = (s: Switch, device: string) => s.ports.find((p) => p.device === device)
export const carries = (p: Port, vlan: number) => (p.mode === 'trunk' ? p.carries?.includes(vlan) ?? true : p.vlan === vlan)

const LABELS: Record<string, string> = { lea: 'Lea', nina: 'Nina', timo: 'Timo', imprimante: 'Imprimante', borne: 'Borne Wi-Fi' }

export function etage(net: Network, device: string): Machine {
  const here = Object.keys(LABELS).filter((id) => net.devices.some((d) => d.id === id))
  // L'ordre des prises suit l'adresse du réseau : il change d'une partie à l'autre.
  const turn = Number(deviceById(net, device).nics[0]!.ip.split('.')[2])
  const ports = Array.from({ length: UPLINK }, (_, i): Port => {
    const id = i < here.length ? here[(i + turn) % here.length]! : undefined
    return { id: i + 1, mode: 'dynamic', vlan: 1, description: '', ...(id && { device: id, description: LABELS[id]!, mac: deviceById(net, id).nics[0]!.mac }) }
  })
  Object.assign(ports[UPLINK - 1]!, { mode: 'trunk', description: 'Switch central' })
  const ios: Switch = { vlans: { 1: 'default' }, ports, acls: {}, svis: { 1: { ip: deviceById(net, device).nics[0]!.ip, mask: '255.255.255.0' } }, saved: '', far: {}, traffic: [] }
  const m: Machine = { device, hostname: 'SW-ETAGE', user: 'admin', home: '/', cwd: '/', root: dir({}, 'admin'), history: [], contacted: [], services: {}, procs: [], listens: [22], ios }
  save(m)
  return m
}

/** Deux appareils branchés se voient-ils ? Il faut des prises allumées, le même VLAN, et un lien montant qui le transporte. */
export function wired({ ports, far }: Switch, a: string, b: string): boolean {
  const [pa, pb] = [a, b].map((id) => ports.find((p) => p.device === id))
  if (!pa && !pb) return true
  if ((pa && !live(pa)) || (pb && !live(pb))) return false
  const vlan = pa ? pa.vlan : far[a] ?? 1
  if (vlan !== (pb ? pb.vlan : far[b] ?? 1)) return false
  const up = ports[UPLINK - 1]!
  return (!!pa && !!pb) || (live(up) && carries(up, vlan))
}

/** Un appareil inconnu branché sur un port protégé : le switch coupe la prise. Renvoie les ports touchés. */
export function intrude(s: Switch): Port[] {
  const hit = s.ports.filter((p) => p.visitor && p.secure?.on && live(p) && p.secure.macs.length + 1 > p.secure.max)
  for (const p of hit) Object.assign(p, { err: true, mac: p.visitor, visitor: undefined })
  return hit
}

const inside = (ip: string, [base, wild]: Range) => ((toInt(ip) ^ toInt(base)) & ~toInt(wild)) === 0
/** La première ligne qui correspond décide ; à la fin, une ligne invisible refuse tout. */
export const verdict = (acl: Ace[], from: string, to: string) => acl.find((e) => !e.port && ['ip', 'tcp'].includes(e.proto) && inside(from, e.from) && inside(to, e.to))
/** Paquets comptés par chaque ligne, une fois l'ACL posée sur une interface. */
export const hits = (s: Switch, name: string, ace: Ace) =>
  Object.values(s.svis).some((v) => v.acl === name) ? s.traffic.filter((t) => verdict(s.acls[name]!, t.from, t.to) === ace).reduce((n, t) => n + t.count, 0) : 0

const range = ([ip, wild]: Range) => (wild === '255.255.255.255' ? 'any' : wild === '0.0.0.0' ? `host ${ip}` : `${ip} ${wild}`)
export const aceText = (e: Ace) => `${e.seq} ${e.action} ${e.proto} ${range(e.from)} ${range(e.to)}${e.port ? ` eq ${e.port}` : ''}`

/** « 10,20-22 » */
export const spread = (list: number[]) => [...new Set(list)].sort((a, b) => a - b).join(',')

export function running(m: Machine): string[] {
  const s = m.ios!
  const out = ['!', `hostname ${m.hostname}`, '!']
  for (const [id, name] of Object.entries(s.vlans)) if (id !== '1') out.push(`vlan ${id}`, ` name ${name}`, '!')
  for (const p of s.ports) {
    out.push(`interface ${long(p)}`)
    if (p.description) out.push(` description ${p.description}`)
    if (p.vlan !== 1) out.push(` switchport access vlan ${p.vlan}`)
    if (p.mode === 'trunk' && p.carries) out.push(` switchport trunk allowed vlan ${spread(p.carries)}`)
    if (p.mode !== 'dynamic') out.push(` switchport mode ${p.mode}`)
    if (p.secure?.on) out.push(' switchport port-security')
    if (p.secure && p.secure.max !== 1) out.push(` switchport port-security maximum ${p.secure.max}`)
    if (p.secure?.sticky) out.push(' switchport port-security mac-address sticky', ...p.secure.macs.map((mac) => ` switchport port-security mac-address sticky ${dotted(mac)}`))
    if (p.off) out.push(' shutdown')
    out.push('!')
  }
  for (const [id, v] of Object.entries(s.svis)) out.push(`interface Vlan${id}`, v.ip ? ` ip address ${v.ip} ${v.mask}` : ' no ip address', ...(v.acl ? [` ip access-group ${v.acl} in`] : []), '!')
  for (const [name, acl] of Object.entries(s.acls)) out.push(`ip access-list extended ${name}`, ...acl.map((e) => ` ${aceText(e)}`), '!')
  return [...out, 'end']
}
export const save = (m: Machine) => { m.ios!.saved = running(m).join('\n') }
export const isSaved = (m: Machine) => m.ios!.saved === running(m).join('\n')

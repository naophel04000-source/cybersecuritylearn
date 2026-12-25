import type { Machine } from './machine'
import { wired } from './switch'

export type Nic = { dev: string; ip: string; prefix: number; mac: string; lan: string }
export type Neighbour = { ip: string; mac: string }
export type Device = {
  id: string
  name: string
  nics: Nic[]
  gateway?: string
  /** Table ARP déjà remplie. Une entrée fausse détourne le trafic, comme un ARP spoofing. */
  arp?: Neighbour[]
  /** Ports TCP ouverts. */
  ports?: number[]
  /** Câble débranché : plus aucun signal. */
  unplugged?: boolean
  /** Système de l'appareil, quand ce n'est pas Linux : on s'y connecte par ssh. */
  os?: 'windows' | 'ios'
}
/** Le PC qu'un client a posé sur l'établi : « pc-nina » appartient à nina. */
export const isClientPc = (id: string) => id.startsWith('pc-')
/** `lans` associe chaque réseau local au switch qui le relie (null : câble direct). */
export type Network = { devices: Device[]; lans: Record<string, string | null>; /** Noms de domaine connus. */ dns?: Record<string, string>; /** Domaines déposés : âge en jours et titulaire. */ whois?: Record<string, { age: number; owner: string }>; /** Disque du serveur, quand un site du jeu y tourne vraiment. */ server?: Machine; /** Les disques des ordinateurs de la partie, par appareil. */ hosts?: Record<string, Machine>; /** Attaque en cours sur le serveur : ces adresses envoient chacune `rate` demandes par seconde. */ flood?: { from: string[]; rate: number }; /** Ce que le DHCP propose à un poste sans adresse. */ dhcp?: { ip: string; server: string; gateway: string } }

export const toInt = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
export const toIp = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
const maskOf = (prefix: number) => (prefix === 0 ? 0 : (-1 << (32 - prefix)) >>> 0)

export const isIp = (s: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s) && s.split('.').every((p) => Number(p) <= 255)
export const networkOf = (ip: string, prefix: number) => toIp((toInt(ip) & maskOf(prefix)) >>> 0)
export const broadcastOf = (ip: string, prefix: number) => toIp((toInt(ip) | ~maskOf(prefix)) >>> 0)
export const sameNetwork = (a: string, b: string, prefix: number) => networkOf(a, prefix) === networkOf(b, prefix)

export const deviceById = (net: Network, id: string) => {
  const device = net.devices.find((d) => d.id === id)
  if (!device) throw new Error(`Appareil inconnu : ${id}`)
  return device
}

/** Le switch d'étage sépare les VLAN et coupe des prises : deux appareils du même plan peuvent ne plus se voir. */
const connected = (net: Network, a: string, b: string) => {
  const ios = net.hosts?.['switch-etage']?.ios
  return !ios || wired(ios, a, b)
}

/** `path` liste les appareils traversés, switch compris. `routers` compte les routers franchis. */
export type Route = { ok: boolean; path: string[]; routers: number }

/** Achemine un paquet saut par saut, comme le ferait un vrai réseau : voisin direct, sinon passerelle. */
// shortcut: pas de NAT, à ajouter avec la mission de l'acte 1 qui l'enseigne.
export function route(net: Network, fromId: string, dst: string): Route {
  let device = deviceById(net, fromId)
  const path = [device.id]
  let routers = 0
  if (device.unplugged) return { ok: device.nics.some((n) => n.ip === dst), path, routers }
  while (!device.nics.some((n) => n.ip === dst)) {
    const direct = device.nics.find((n) => sameNetwork(n.ip, dst, n.prefix))
    const nextIp = direct ? dst : device.gateway
    const nic = direct ?? device.nics.find((n) => nextIp && sameNetwork(n.ip, nextIp, n.prefix))
    const mac = device.arp?.find((a) => a.ip === nextIp)?.mac
    const next = nic && net.devices.find((d) => d.nics.some((n) => n.lan === nic.lan && (mac ? n.mac === mac : n.ip === nextIp)))
    if (!nic || !next || routers > 63 || !connected(net, device.id, next.id)) return { ok: false, path, routers }
    const link = net.lans[nic.lan]
    if (link) path.push(link)
    path.push(next.id)
    device = next
    if (!next.nics.some((n) => n.ip === dst)) routers++
  }
  return { ok: true, path, routers }
}

/** Table ARP d'un appareil : ses entrées connues, puis celles apprises en contactant `contacted`. */
export function neighbours(net: Network, id: string, contacted: string[]): (Neighbour | { ip: string; mac: null })[] {
  const device = deviceById(net, id)
  const table: (Neighbour | { ip: string; mac: null })[] = [...(device.arp ?? [])]
  for (const dst of contacted) {
    const direct = device.nics.find((n) => sameNetwork(n.ip, dst, n.prefix))
    const ip = direct ? dst : device.gateway
    if (!ip || table.some((a) => a.ip === ip) || device.nics.some((n) => n.ip === ip)) continue
    const lan = (direct ?? device.nics[0])?.lan
    const mac = net.devices.find((d) => connected(net, id, d.id) && d.nics.some((n) => n.lan === lan && n.ip === ip))?.nics.find((n) => n.ip === ip)?.mac ?? null
    table.push({ ip, mac })
  }
  return table
}

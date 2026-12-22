export type Nic = { dev: string; ip: string; prefix: number; mac: string; lan: string }
export type Device = { id: string; name: string; nics: Nic[]; gateway?: string }
/** `lans` associe chaque réseau local au switch qui le relie (null : câble direct). */
export type Network = { devices: Device[]; lans: Record<string, string | null> }

export const toInt = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
const toIp = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')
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

/** `path` liste les appareils traversés, switch compris. `routers` compte les routers franchis. */
export type Route = { ok: boolean; path: string[]; routers: number }

/** Achemine un paquet saut par saut, comme le ferait un vrai réseau : voisin direct, sinon passerelle. */
// shortcut: ni ARP ni NAT visibles, à ajouter avec les missions 2 et 3 qui les enseignent.
export function route(net: Network, fromId: string, dst: string): Route {
  let device = deviceById(net, fromId)
  const path = [device.id]
  let routers = 0
  while (!device.nics.some((n) => n.ip === dst)) {
    const direct = device.nics.find((n) => sameNetwork(n.ip, dst, n.prefix))
    const nextIp = direct ? dst : device.gateway
    const nic = direct ?? device.nics.find((n) => nextIp && sameNetwork(n.ip, nextIp, n.prefix))
    const next = nic && net.devices.find((d) => d.nics.some((n) => n.lan === nic.lan && n.ip === nextIp))
    if (!nic || !next || routers > 63) return { ok: false, path, routers }
    const link = net.lans[nic.lan]
    if (link) path.push(link)
    path.push(next.id)
    device = next
    if (!next.nics.some((n) => n.ip === dst)) routers++
  }
  return { ok: true, path, routers }
}

import { deviceById, isIp, route, type Network, type Route } from './network'
import { blocked, fromHosts, openPorts, readRoot, swamped } from './host'
import { fromDisk } from '../sites/serveur'
import { SITES } from '../sites'
import { HOST, serve, type Page } from '../sites/amarre'

/** Sans serveur DNS joignable dans resolv.conf, aucun nom n'est traduit. */
export function hasDns(net: Network, device: string) {
  const m = net.hosts?.[device]
  const asked = m && readRoot(m, '/etc/resolv.conf').match(/^\s*nameserver\s+(\S+)/m)?.[1]
  return !m || (!!asked && (asked === '127.0.0.53' || asked === net.dns?.['router.quai9.lan']))
}
export function resolve(net: Network, host: string, device?: string) {
  const name = host.toLowerCase()
  const local = device && fromHosts(net.hosts?.[device], host)
  if (local) return local
  if (device && !isIp(host) && !hasDns(net, device)) return null
  // hasOwn : « constructor » n'est pas un nom de domaine.
  return isIp(host) ? host : net.dns && Object.hasOwn(net.dns, name) ? net.dns[name]! : null
}

export type Response = { url: string; status: number; html: string; ip: string | null; route: Route | null; error?: 'dns' | 'unreachable' | 'refused' | 'timeout' } & Pick<Page, 'plain' | 'to' | 'flag'>

/** Visite une page du jeu depuis un appareil : nom, trajet, port, puis contenu. Rien ne sort du navigateur. */
export function request(net: Network, device: string, input: string, agent = 'Mozilla/5.0 Firefox/128.0'): Response {
  const match = input.trim().match(/^(?:(https?):\/\/)?([^/:?#]+)([^?#]*)/i)
  const [, scheme = 'http', host = '', path = ''] = match ?? []
  const url = `${scheme.toLowerCase()}://${host}${path || '/'}`
  const ip = resolve(net, host, device)
  if (!ip) return { url, status: 0, html: '', ip, route: null, error: 'dns' }
  const trip = route(net, device, ip)
  if (!trip.ok) return { url, status: 0, html: '', ip, route: trip, error: 'unreachable' }
  const target = trip.path.at(-1)!
  const port = scheme.toLowerCase() === 'https' ? 443 : 80
  if (blocked(net, target, deviceById(net, device).nics[0]!.ip, port)) return { url, status: 0, html: '', ip, route: trip, error: 'timeout' }
  if (!openPorts(net, target).includes(port)) return { url, status: 0, html: '', ip, route: trip, error: 'refused' }
  if (swamped(net, target)) return { url, status: 503, html: '<h1>503 Service Temporarily Unavailable</h1><p>Le serveur est débordé.</p>', ip, route: trip }
  const name = isIp(host) ? Object.entries(net.dns ?? {}).find(([, a]) => a === ip)?.[0] : host.toLowerCase()
  if (name === HOST && net.server) {
    const query = input.match(/\?[^#]*/)?.[0] ?? ''
    const from = deviceById(net, device).nics[0]!.ip
    let where = path || '/'
    try { where = decodeURIComponent(where) } catch { /* Un % isolé reste tel quel. */ }
    const res = serve(net.server, from, where, query, agent)
    return { url, ip, route: trip, ...res, to: res.to && `${scheme.toLowerCase()}://${host}${res.to}` }
  }
  const disk = net.hosts?.[target]
  if (name === 'serveur.quai9.lan' && disk) return { url, ip, route: trip, ...fromDisk(disk, path || '/') }
  const site = SITES[name ?? '']
  const page = site && Object.hasOwn(site, path || '/') ? site[path || '/'] : undefined
  const made = typeof page === 'function' ? page(net) : page
  if (made && typeof made !== 'string') return { url, ip, route: trip, ...made, to: made.to && `${scheme.toLowerCase()}://${host}${made.to}` }
  const html = made
  return { url, status: html ? 200 : 404, html: html ?? '<h1>404</h1><p>Cette page n’existe pas.</p>', ip, route: trip }
}

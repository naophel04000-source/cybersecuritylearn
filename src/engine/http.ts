import { deviceById, isIp, route, type Network, type Route } from './network'
import { SITES } from '../sites'

export function resolve(net: Network, host: string) {
  const name = host.toLowerCase()
  // hasOwn : « constructor » n'est pas un nom de domaine.
  return isIp(host) ? host : net.dns && Object.hasOwn(net.dns, name) ? net.dns[name]! : null
}

export type Response = { url: string; status: number; html: string; ip: string | null; route: Route | null; error?: 'dns' | 'unreachable' | 'refused' }

/** Visite une page du jeu depuis un appareil : nom, trajet, port, puis contenu. Rien ne sort du navigateur. */
export function request(net: Network, device: string, input: string): Response {
  const match = input.trim().match(/^(?:(https?):\/\/)?([^/:?#]+)([^?#]*)/i)
  const [, scheme = 'http', host = '', path = ''] = match ?? []
  const url = `${scheme.toLowerCase()}://${host}${path || '/'}`
  const ip = resolve(net, host)
  if (!ip) return { url, status: 0, html: '', ip, route: null, error: 'dns' }
  const trip = route(net, device, ip)
  if (!trip.ok) return { url, status: 0, html: '', ip, route: trip, error: 'unreachable' }
  const target = deviceById(net, trip.path.at(-1)!)
  if (!target.ports?.includes(scheme.toLowerCase() === 'https' ? 443 : 80)) return { url, status: 0, html: '', ip, route: trip, error: 'refused' }
  const name = isIp(host) ? Object.entries(net.dns ?? {}).find(([, a]) => a === ip)?.[0] : host.toLowerCase()
  const site = SITES[name ?? '']
  const page = site && Object.hasOwn(site, path || '/') ? site[path || '/'] : undefined
  const html = typeof page === 'function' ? page(net) : page
  return { url, status: html ? 200 : 404, html: html ?? '<h1>404</h1><p>Cette page n’existe pas.</p>', ip, route: trip }
}

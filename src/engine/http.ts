import { deviceById, isIp, route, type Network, type Route } from './network'
import { SITES } from '../sites'
import { HOST, serve, type Page } from '../sites/amarre'

export function resolve(net: Network, host: string) {
  const name = host.toLowerCase()
  // hasOwn : « constructor » n'est pas un nom de domaine.
  return isIp(host) ? host : net.dns && Object.hasOwn(net.dns, name) ? net.dns[name]! : null
}

export type Response = { url: string; status: number; html: string; ip: string | null; route: Route | null; error?: 'dns' | 'unreachable' | 'refused' } & Pick<Page, 'plain' | 'to' | 'flag'>

/** Visite une page du jeu depuis un appareil : nom, trajet, port, puis contenu. Rien ne sort du navigateur. */
export function request(net: Network, device: string, input: string, agent = 'Mozilla/5.0 Firefox/128.0'): Response {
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
  if (name === HOST && net.server) {
    const query = input.match(/\?[^#]*/)?.[0] ?? ''
    const from = deviceById(net, device).nics[0]!.ip
    let where = path || '/'
    try { where = decodeURIComponent(where) } catch { /* Un % isolé reste tel quel. */ }
    const res = serve(net.server, from, where, query, agent)
    return { url, ip, route: trip, ...res, to: res.to && `${scheme.toLowerCase()}://${host}${res.to}` }
  }
  const site = SITES[name ?? '']
  const page = site && Object.hasOwn(site, path || '/') ? site[path || '/'] : undefined
  const html = typeof page === 'function' ? page(net) : page
  return { url, status: html ? 200 : 404, html: html ?? '<h1>404</h1><p>Cette page n’existe pas.</p>', ip, route: trip }
}

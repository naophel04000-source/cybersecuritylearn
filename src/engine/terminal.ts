import { blocked, openPorts } from './host'
import { broadcastOf, deviceById, isIp, neighbours, networkOf, route, type Network, type Route } from './network'

export type Mark = 'address' | 'gateway' | 'neighbours'
/** `mark` : ligne que l'indice peut surligner. */
export type Line = { text: string; mark?: Mark; tone?: 'help' | 'error' }
export type Output = { lines: Line[]; clear?: boolean; ping?: Route & { to: string }; port?: { to: string; port: number; ok: boolean } }

export const COMMANDS = ['ip a', 'ip route', 'ip neigh', 'ping ', 'nc -zv ', 'clear', 'help']

const say = (...lines: Line[]): Output => ({ lines })
const help = (text: string): Line => ({ text, tone: 'help' })
const error = (text: string): Line => ({ text, tone: 'error' })

/** Commandes d'un autre système : on oriente au lieu de seulement refuser. */
export const ELSEWHERE: Record<string, string> = {
  ipconfig: 'Commande Windows. Sous Linux : ip a',
  ifconfig: 'Ancienne commande. Aujourd’hui : ip a',
  netstat: 'Ancienne commande. Pour les ports : ss -tln. Pour les routes : ip route',
  arp: 'Ancienne commande. Aujourd’hui : ip neigh',
  telnet: 'Pour tester un port : nc -zv <adresse> <port>',
  route: 'Ancienne commande. Aujourd’hui : ip route',
}

function ip(net: Network, self: string, asked: string[], contacted: string[]): Output {
  const device = deviceById(net, self)
  const args = asked.filter((a) => !/^-(4|c|color)$/.test(a))
  const what = args[0] ?? ''
  // « ip a show eth0 » : une seule carte.
  const [only] = args.slice(1).filter((a) => !['show', 'list', 'dev'].includes(a))
  const showOnly = !only && args.length <= 2
  const link = 'link'.startsWith(what)
  if (what && (link || 'address'.startsWith(what)) && args.length <= 4 && (!only || only === 'lo' || device.nics.some((n) => n.dev === only))) {
    return say(
      ...(only && only !== 'lo' ? [] : [{ text: '1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536' }, ...(link ? [] : [{ text: '    inet 127.0.0.1/8 scope host lo' }])]),
      ...device.nics.flatMap((n, i): Line[] => only && only !== n.dev ? [] : [
        { text: `${i + 2}: ${n.dev}: <${device.unplugged ? 'NO-CARRIER,BROADCAST,MULTICAST,UP' : 'BROADCAST,MULTICAST,UP,LOWER_UP'}> mtu 1500 state ${device.unplugged ? 'DOWN' : 'UP'}` },
        { text: `    link/ether ${n.mac}` },
        ...(device.unplugged || link ? [] : [{ text: `    inet ${n.ip}/${n.prefix} brd ${broadcastOf(n.ip, n.prefix)} scope global ${n.dev}`, mark: 'address' as const }]),
      ]),
    )
  }
  if (what && showOnly && 'route'.startsWith(what)) {
    return say(
      ...(device.gateway ? [{ text: `default via ${device.gateway} dev ${device.nics[0]!.dev}`, mark: 'gateway' as const }] : []),
      ...device.nics.map((n) => ({ text: `${networkOf(n.ip, n.prefix)}/${n.prefix} dev ${n.dev} scope link src ${n.ip}` })),
    )
  }
  if (what && showOnly && ('neighbour'.startsWith(what) || 'neighbor'.startsWith(what))) {
    const table = neighbours(net, self, contacted)
    if (!table.length) return say(help('Table vide : ton poste n’a encore contacté personne.'))
    return say(...table.map((a) => ({ text: a.mac ? `${a.ip} dev ${device.nics[0]!.dev} lladdr ${a.mac} REACHABLE` : `${a.ip} dev ${device.nics[0]!.dev} FAILED`, mark: 'neighbours' as const })))
  }
  return say(error(what ? `ip : option « ${args.join(' ')} » inconnue ici.` : 'ip : il manque quoi afficher.'), help('Essaie : ip a, ip route ou ip neigh'))
}

function ping(net: Network, self: string, args: string[]): Output {
  const rest = args[0] === '-c' ? args.slice(2) : args
  const to = rest[0]
  if (!to || rest.length > 1) return say(error('ping : il faut une adresse.'), help('Exemple : ping 192.168.1.1'))
  if (!isIp(to)) return say(error(`ping : ${to} n’est pas une adresse IP valide.`), help('Quatre nombres de 0 à 255, séparés par des points.'))
  if (to.startsWith('127.')) return say({ text: `64 bytes from ${to}: icmp_seq=1 ttl=64 time=0.03 ms` }, help('Ton poste se répond à lui-même.'))
  const result = route(net, self, to)
  const count = 3
  const lines: Line[] = [{ text: `PING ${to} 56(84) bytes of data.` }]
  for (let i = 1; i <= count; i++) {
    lines.push({ text: result.ok ? `64 bytes from ${to}: icmp_seq=${i} ttl=${64 - result.routers} time=${(0.4 + result.routers * 0.7 + i / 10).toFixed(1)} ms` : `icmp_seq=${i} Destination Host Unreachable` })
  }
  lines.push({ text: `${count} packets transmitted, ${result.ok ? count : 0} received, ${result.ok ? 0 : 100}% packet loss` })
  return { lines, ping: { ...result, to } }
}

function nc(net: Network, self: string, args: string[]): Output {
  const [to, portText] = args.filter((a) => !a.startsWith('-'))
  const port = Number(portText)
  if (!to || !isIp(to) || !Number.isInteger(port) || port < 1 || port > 65535) return say(error('nc : il faut une adresse et un port.'), help('Exemple : nc -zv 192.168.1.1 443'))
  const result = route(net, self, to)
  const target = result.path.at(-1)!
  // Un pare-feu ne répond pas : le client attend, puis abandonne. Un port fermé, lui, refuse tout de suite.
  const silent = result.ok && blocked(net, target, deviceById(net, self).nics[0]!.ip, port)
  const ok = result.ok && !silent && openPorts(net, target).includes(port)
  const text = ok ? `Connection to ${to} ${port} port [tcp] succeeded!` : `nc: connect to ${to} port ${port} (tcp) failed: ${silent ? 'Connection timed out' : result.ok ? 'Connection refused' : 'No route to host'}`
  return { lines: [{ text }], port: { to, port, ok } }
}

/** `contacted` : adresses déjà jointes par ping ou nc, pour remplir la table ARP. */
export function run(net: Network, self: string, input: string, contacted: string[] = []): Output {
  const [command = '', ...args] = input.trim().replace(/^sudo\s+/, '').split(/\s+/)
  switch (command.toLowerCase()) {
    case '': return say()
    case 'ip': return ip(net, self, args, contacted)
    case 'ping': return ping(net, self, args)
    case 'nc': return nc(net, self, args)
    case 'clear': return { lines: [], clear: true }
    case 'help':
    case 'aide': return say(help('ip a : mon adresse'), help('ip route : ma sortie'), help('ip neigh : qui est derrière chaque adresse'), help('ping <adresse> : est-ce que ça répond ?'), help('nc -zv <adresse> <port> : ce port est-il ouvert ?'), help('clear : effacer'))
    default: return say(error(`${command} : commande introuvable`), help(ELSEWHERE[command.toLowerCase()] ?? 'Tape help pour voir les commandes.'))
  }
}

import { HOST, log } from '../../sites/amarre'
import { request } from '../http'
import { deviceById, isIp, route, type Network } from '../network'
import { run } from '../terminal'
import { options, print, toLines, toText, usage, type Context, type Run } from './context'
import { fail, get, messageOf, write } from './files'

const UNKNOWN = 'Nom ou service inconnu'

/** Le DNS seul, comme nslookup et dig. hasOwn : « constructor » n'est pas un nom de domaine. */
function dns(net: Network, host: string): string | null {
  const name = host.toLowerCase().replace(/\.$/, '')
  return net.dns && Object.hasOwn(net.dns, name) ? net.dns[name]! : null
}
const nameOf = (net: Network, ip: string) => Object.entries(net.dns ?? {}).find(([, a]) => a === ip)?.[0]

/** Adresse d'un nom comme le fait Ubuntu : /etc/hosts d'abord, puis le DNS. */
function address({ machine, net }: Context, host: string): string | null {
  if (isIp(host)) return host
  let hosts = ''
  try {
    const node = get(machine, 'root', '/etc/hosts')
    if (node.type === 'file') hosts = node.content
  } catch (e) {
    messageOf(e)
  }
  for (const line of hosts.split('\n')) {
    const [ip = '', ...names] = line.replace(/#.*/, '').trim().split(/\s+/)
    if (isIp(ip) && names.some((n) => n.toLowerCase() === host.toLowerCase())) return ip
  }
  return dns(net, host)
}
/** 127.x.x.x désigne la machine elle-même : le moteur la connaît par sa carte réseau. */
const reach = ({ machine, net }: Context, ip: string) => (ip.startsWith('127.') ? deviceById(net, machine.device).nics[0]!.ip : ip)

const remember = ({ machine }: Context, ip: string) => {
  if (!machine.contacted.includes(ip)) machine.contacted.push(ip)
}

function engine(ctx: Context, args: string[]) {
  const out = run(ctx.net, ctx.machine.device, [ctx.name, ...args].join(' '), ctx.machine.contacted)
  if (out.ping) ctx.result.ping = out.ping
  if (out.port) ctx.result.port = out.port
  const done = out.ping ?? out.port
  if (done) remember(ctx, done.to)
  ctx.lines.push(...out.lines)
  return done && !done.ok ? 1 : undefined
}

const ping: Run = (ctx) => {
  const { rest } = options(ctx, '', 'cWi')
  const host = rest[0]
  // Une adresse mal écrite garde l'explication du moteur, plus utile que « nom inconnu ».
  if (rest.length !== 1 || !host || /^[\d.]+$/.test(host)) return engine(ctx, rest)
  const ip = address(ctx, host) ?? fail(`${host}: ${UNKNOWN}`)
  const from = ctx.lines.length
  const code = engine(ctx, [ip])
  const first = ctx.lines[from]!
  if (first.text.startsWith('PING')) ctx.lines[from] = { ...first, text: `PING ${host} (${ip}) 56(84) bytes of data.` }
  return code
}

const nc: Run = (ctx) => {
  const at = ctx.args.findIndex((a) => !a.startsWith('-'))
  const host = ctx.args[at]
  if (!host || (/^[\d.]+$/.test(host) && !isIp(host))) return engine(ctx, ctx.args)
  const ip = address(ctx, host) ?? fail(`${host}: ${UNKNOWN}`)
  return engine(ctx, ctx.args.with(at, reach(ctx, ip)))
}

const traceroute: Run = (ctx) => {
  const { net, machine } = ctx
  const { rest } = options(ctx, 'n')
  const host = rest[0] ?? usage('il manque une adresse')
  const ip = address(ctx, host) ?? fail(`${host}: ${UNKNOWN}`)
  const target = reach(ctx, ip)
  const trip = route(net, machine.device, target)
  remember(ctx, target)
  // Même voyage qu'un ping : le plan l'anime et une mission peut l'accepter comme preuve.
  ctx.result.ping = { ...trip, to: target }
  const devices = trip.path.flatMap((id) => net.devices.find((d) => d.id === id) ?? [])
  const hops = devices.slice(1).map((d, i, all) => {
    if (trip.ok && i === all.length - 1) return ip
    return d.nics.find((n) => devices[i]!.nics.some((p) => p.lan === n.lan))!.ip
  })
  if (!hops.length && trip.ok) hops.push(ip)
  print(ctx, [
    `traceroute to ${host} (${ip}), 30 hops max, 60 byte packets`,
    ...hops.map((hop, i) => `${String(i + 1).padStart(2)}  ${hop}  ${[0.4, 0.5, 0.6].map((t) => `${(t + i * 0.7).toFixed(1)} ms`).join('  ')}`),
    ...(trip.ok ? [] : [1, 2, 3].map((n) => `${String(hops.length + n).padStart(2)}  * * *`)),
  ])
  return trip.ok ? 0 : 1
}

const ss: Run = (ctx) => {
  const { on } = options(ctx, 'tulnpa')
  const ports = on.has('u') && !on.has('t') ? [] : (deviceById(ctx.net, ctx.machine.device).ports ?? [])
  const row = (...cells: string[]) => cells.map((c, i) => c.padEnd([8, 8, 8, 20, 0][i]!)).join('')
  print(ctx, [row('State', 'Recv-Q', 'Send-Q', 'Local Address:Port', 'Peer Address:Port'), ...ports.map((p) => row('LISTEN', '0', '128', `0.0.0.0:${p}`, '0.0.0.0:*'))])
}

const reverse = (ip: string) => `${ip.split('.').reverse().join('.')}.in-addr.arpa`

const nslookup: Run = (ctx) => {
  const host = ctx.args[0] ?? usage('il manque un nom')
  const found = isIp(host) ? nameOf(ctx.net, host) : dns(ctx.net, host)
  if (!found) {
    print(ctx, ['Server:\t\t127.0.0.53', 'Address:\t127.0.0.53#53', '', `** server can't find ${isIp(host) ? reverse(host) : host}: NXDOMAIN`])
    return 1
  }
  if (isIp(host)) return print(ctx, [`${reverse(host)}\tname = ${found}.`])
  print(ctx, ['Server:\t\t127.0.0.53', 'Address:\t127.0.0.53#53', '', 'Non-authoritative answer:', `Name:\t${host}`, `Address: ${found}`])
}

const host: Run = (ctx) => {
  const asked = ctx.args[0] ?? usage('il manque un nom')
  const found = isIp(asked) ? nameOf(ctx.net, asked) : dns(ctx.net, asked)
  const shown = isIp(asked) ? reverse(asked) : asked
  print(ctx, [!found ? `Host ${shown} not found: 3(NXDOMAIN)` : isIp(asked) ? `${shown} domain name pointer ${found}.` : `${asked} has address ${found}`])
  return found ? 0 : 1
}

const dig: Run = (ctx) => {
  const words = ctx.args.filter((a) => !a.startsWith('+') && !a.startsWith('@') && a.toUpperCase() !== 'A')
  const asked = words[0] ?? usage('il manque un nom')
  if (words.length > 1) usage('ici, dig ne lit que les adresses (type A) d’un seul nom')
  const found = dns(ctx.net, asked)
  if (ctx.args.includes('+short')) return print(ctx, found ? [found] : [])
  print(ctx, [
    `; <<>> DiG 9.18.28 <<>> ${ctx.args.join(' ')}`,
    `;; ->>HEADER<<- opcode: QUERY, status: ${found ? 'NOERROR' : 'NXDOMAIN'}, id: 4242`,
    `;; flags: qr rd ra; QUERY: 1, ANSWER: ${found ? 1 : 0}, AUTHORITY: 0, ADDITIONAL: 0`,
    '', ';; QUESTION SECTION:', `;${asked}.\t\tIN\tA`, '',
    ...(found ? [';; ANSWER SECTION:', `${asked}.\t300\tIN\tA\t${found}`, ''] : []),
    ';; SERVER: 127.0.0.53#53(127.0.0.53) (UDP)',
  ])
}

const curl: Run = (ctx) => {
  const { on, values, rest } = options(ctx, 'IsSLk', 'o')
  const asked = rest[0] ?? usage('il manque une adresse')
  const [, scheme = 'http', name = '', port, path = ''] = asked.match(/^(?:([a-z][a-z\d+.-]*):\/\/)?([^/:?#]+)(?::(\d+))?([/?#].*)?$/i) ?? fail('(3) URL rejected: Malformed input to a URL function')
  const secure = scheme.toLowerCase() === 'https'
  if (!secure && scheme.toLowerCase() !== 'http') fail(`(1) Protocol "${scheme}" not supported`)
  const found = address(ctx, name) ?? fail(`(6) Could not resolve host: ${name}`)
  const ip = reach(ctx, found)
  // Le nom trouvé dans /etc/hosts passe avant le DNS : request() reçoit donc la réponse déjà choisie.
  const page = request({ ...ctx.net, dns: { ...ctx.net.dns, [name.toLowerCase()]: ip } }, ctx.machine.device, `${scheme}://${name === found ? ip : name}${path}`, 'curl/8.5.0')
  ctx.result.web = page
  remember(ctx, ip)
  const usual = secure ? 443 : 80
  const cannot = (why: string) => fail(`(7) Failed to connect to ${name} port ${port ?? usual}: ${why}`)
  if (page.error === 'unreachable') cannot('No route to host')
  // Le web du jeu n'écoute que sur 80 et 443.
  if (page.error || (port && Number(port) !== usual)) cannot('Connection refused')
  // Sans -L, curl s'arrête à la redirection, comme en vrai.
  const body = page.to && !on.has('L') ? [] : toLines(page.html)
  const lines = on.has('I')
    ? [
        `HTTP/1.1 ${page.status} ${{ 200: 'OK', 302: 'Found', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error' }[page.status] ?? ''}`,
        'Server: nginx/1.24.0 (Ubuntu)',
        `Date: ${new Date().toUTCString()}`,
        `Content-Type: text/${page.plain ? 'plain' : 'html'}; charset=utf-8`,
        ...(page.to ? [`Location: ${page.to}`] : []),
        `Content-Length: ${new TextEncoder().encode(page.html).length}`,
        'Connection: keep-alive',
        '',
      ]
    : body
  const file = values.get('o')
  if (file) write(ctx.machine, ctx.user, file, toText(lines))
  else print(ctx, lines)
}

const whois: Run = (ctx) => {
  const name = (ctx.args[0] ?? usage('il manque un domaine')).toLowerCase()
  if (name.includes('@')) fail('donne seulement le domaine, après le @')
  const known = ctx.net.whois && Object.hasOwn(ctx.net.whois, name) ? ctx.net.whois[name]! : fail(`aucun domaine déposé sous le nom ${name}`)
  print(ctx, [
    `Domain Name: ${name}`,
    `Creation Date: ${new Date(Date.now() - known.age * 864e5).toISOString().slice(0, 10)}  (il y a ${known.age > 730 ? `${Math.floor(known.age / 365)} ans` : `${known.age} jours`})`,
    `Registrant: ${known.owner}`,
  ])
}

const SERVICES: Record<number, [string, string]> = { 22: ['ssh', 'OpenSSH 9.6p1'], 80: ['http', 'nginx 1.24.0'], 443: ['https', 'nginx 1.24.0'], 143: ['imap', 'Dovecot'], 993: ['imaps', 'Dovecot'], 25: ['smtp', 'Postfix'] }

const nmap: Run = (ctx) => {
  const { on, values, rest } = options(ctx, 'sVSTPnFA', 'p')
  const host = rest[0] ?? usage('il manque une machine')
  if (rest.length > 1 || /[/*]/.test(host)) usage('ici, une seule machine à la fois')
  const ip = address(ctx, host) ?? fail(`${host}: ${UNKNOWN}`)
  const target = reach(ctx, ip)
  const trip = route(ctx.net, ctx.machine.device, target)
  remember(ctx, target)
  ctx.result.scan = target
  if (!trip.ok) return print(ctx, ['Starting Nmap 7.94', 'Note: Host seems down.', 'Nmap done: 1 IP address (0 hosts up) scanned'])
  const wanted = values.get('p')
  if (wanted && !/^(-|\d+(-\d+)?(,\d+(-\d+)?)*)$/.test(wanted)) usage('-p attend des ports, comme -p 22,80')
  const inside = (port: number) => !wanted || wanted === '-' || wanted.split(',').some((r) => { const [a = 0, b = a] = r.split('-').map(Number); return port >= a && port <= b })
  const open = (deviceById(ctx.net, trip.path.at(-1)!).ports ?? []).filter(inside)
  const versions = on.has('V') || on.has('A')
  print(ctx, [
    'Starting Nmap 7.94',
    `Nmap scan report for ${host} (${ip})`,
    'Host is up (0.00052s latency).',
    ...(open.length ? [`PORT     STATE SERVICE${versions ? ' VERSION' : ''}`, ...open.map((p) => `${`${p}/tcp`.padEnd(8)} open  ${(SERVICES[p]?.[0] ?? 'unknown').padEnd(versions ? 7 : 0)}${versions ? ` ${SERVICES[p]?.[1] ?? ''}` : ''}`)] : ['All scanned ports are closed']),
    '', 'Nmap done: 1 IP address (1 host up) scanned',
  ])
  // Chercher les versions interroge le site avec des pages qui n'existent pas : ça se voit dans ses logs.
  if (versions && ctx.net.server && ctx.net.dns?.[HOST] === target)
    for (const path of ['/nmaplowercheck17', '/HNAP1', '/evox/about']) log(ctx.net.server, deviceById(ctx.net, ctx.machine.device).nics[0]!.ip, path, 404, 162, 'Mozilla/5.0 (compatible; Nmap Scripting Engine)')
}

export const NETWORK_COMMANDS: Record<string, Run> = { ip: (ctx) => engine(ctx, ctx.args), ping, nc, traceroute, ss, nslookup, host, dig, whois, nmap, curl }

import type { Machine } from '../engine/machine'
import { deviceById, toInt, type Network } from '../engine/network'
import { dir, file, get, messageOf, namesIn, read, write } from '../engine/shell/files'
import { select, SqlError } from '../engine/sql'
import { escape } from './escape'

/** Amarre 3, l'application à attaquer. Elle vit vraiment sur le disque du serveur : ses fichiers, ses comptes et ses logs. */
export const HOST = 'amarre.quai9.lan'
export const ROOT = '/var/www/amarre'
export const LOG = '/var/log/nginx/access.log'
const ACCOUNTS = '/var/lib/amarre/agents.csv'
export const LIMIT = 100

const LOGIN = `<style>
  :root { --accent: #8a3b12; background: #f4efe6 }
  body { max-width: 34rem; padding-top: 1rem }
  form { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem }
  input { display: block; width: 100% }
</style>
<h1>Amarre 3</h1>
<form action="/connexion.php">
  <label>Nom <input name="nom" autocomplete="off"></label>
  <label>Code <input name="code" type="password" autocomplete="off"></label>
  <button>Entrer</button>
</form>
`
const CONNEXION = `<?php
// Amarre 3 : vérifie le nom et le code.
$nom = $_GET['nom'];
$code = $_GET['code'];

$req = $db->query("SELECT nom FROM agents WHERE nom = '$nom' AND code = '$code'");

$agent = $req->fetch();
if (!$agent) refuser();
ouvrir_session($agent);
`
const PORTES = `<?php
// Amarre 3 : ouvre la porte demandée.
verifier_session();
$porte = $_GET['ouvrir'];

$req = $db->prepare("SELECT moteur FROM portes WHERE nom = ?");
$req->execute([$porte]);

$moteur = $req->fetch();
if ($moteur) lever($moteur);
`

/** Fichiers ajoutés au disque du serveur quand l'application est installée. */
export function install(net: Network) {
  const salt = toInt(deviceById(net, 'poste').nics[0]!.ip) + toInt(deviceById(net, 'serveur').nics[0]!.ip) * 7
  const code = (n: number) => String(1000 + ((salt * 31 + n * 2657) % 9000))
  const agents = ['ines', 'oda', 'timo'].map((nom, i) => ({ nom, code: code(i + 1) }))
  const dump = `-- Sauvegarde d'Amarre 3, à effacer après la mise à jour\n${agents.map((a) => `INSERT INTO agents VALUES ('${a.nom}', '${a.code}');`).join('\n')}\n`
  return {
    www: dir({
      'index.html': file(LOGIN, 'admin'),
      'connexion.php': file(CONNEXION, 'admin'),
      'portes.php': file(PORTES, 'admin'),
      'robots.txt': file('User-agent: *\nDisallow: /sauvegarde/\n', 'admin'),
      sauvegarde: dir({ 'agents.sql': file(dump, 'admin') }, 'admin'),
    }, 'admin'),
    lib: dir({ amarre: dir({ 'agents.csv': file(`nom,code\n${agents.map((a) => `${a.nom},${a.code}`).join('\n')}\n`, 'root', 0o600) }, 'root', 0o700) }, 'root'),
  }
}

/** Remet la page de connexion d'origine, faille comprise. */
export const restore = (m: Machine) => write(m, 'root', `${ROOT}/connexion.php`, CONNEXION)
export const isOriginal = (m: Machine) => readText(m, `${ROOT}/connexion.php`) === CONNEXION

export const readText = (m: Machine, path: string) => {
  try {
    return read(m, 'root', path)
  } catch (e) {
    messageOf(e)
    return null
  }
}
export const accounts = (m: Machine) => (readText(m, ACCOUNTS) ?? '').trim().split('\n').slice(1).map((l) => { const [nom = '', code = ''] = l.split(','); return { nom, code } })

export type Login = { agent: string | null; error?: string; sql?: string }

/** Exécute connexion.php tel qu'il est écrit sur le disque : le corriger change vraiment le résultat. */
export function login(m: Machine, nom: string, code: string): Login {
  const source = readText(m, `${ROOT}/connexion.php`)
  if (source === null) return { agent: null, error: 'connexion.php est introuvable' }
  const php = source.replace(/\/\*[^]*?\*\/|(?:\/\/|#).*$/gm, '')
  const given: Record<string, string> = { nom, code }
  const call = php.match(/\$(\w+)\s*=\s*\$db->(query|prepare)\(\s*(?:"([^"]*)"|'([^']*)'|\$(\w+))\s*\)\s*(;?)/)
  if (!call) {
    const typo = php.match(/\$db->(\w+)/)?.[1]
    return { agent: null, error: typo && !['query', 'prepare'].includes(typo) ? `PHP : la fonction ${typo} n’existe pas` : 'PHP : aucune requête lisible dans connexion.php' }
  }
  const [, name, how, double, single, variable, end] = call
  if (!end) return { agent: null, error: 'PHP : il manque un « ; » après la requête' }
  const stored = variable && php.match(new RegExp(`\\$${variable}\\s*=\\s*(?:"([^"]*)"|'([^']*)')\\s*;`))
  if (variable && !stored) return { agent: null, error: `PHP : la variable $${variable} n’existe pas` }
  const live = double ?? (stored ? stored[1] : undefined)
  // Entre guillemets doubles, PHP colle les variables dans le texte. C'est toute la faille.
  let sql = live !== undefined ? live.replace(/\{?\$(nom|code)\b\}?/g, (_, key: string) => given[key]!) : single ?? (stored ? stored[2] : '') ?? ''
  const params: string[] = []
  let ready = call.index!
  if (how === 'prepare') {
    const run = php.match(new RegExp(`\\$${name}->execute\\(\\s*\\[([^\\]]*)\\]\\s*\\)\\s*(;?)`))
    if (!run) return { agent: null, error: php.includes(`$${name}->execute`) ? 'PHP : execute attend ses valeurs entre crochets, comme [$nom, $code]' : `PHP : il manque $${name}->execute([$nom, $code]);` }
    if (run.index! < ready) return { agent: null, error: 'PHP : execute doit venir après prepare' }
    ready = run.index!
    if (!run[2]) return { agent: null, error: 'PHP : il manque un « ; » après execute' }
    const list = run[1]!.split(',').map((a) => a.trim()).filter(Boolean)
    const named = new Map(list.flatMap((a) => { const p = a.match(/^['"]:?(\w+)['"]\s*=>\s*\$(\w+)$/); return p ? [[p[1]!, given[p[2]!] ?? '']] : [] }))
    if (named.size) sql = sql.replace(/:(\w+)/g, (_, key: string) => { params.push(named.get(key) ?? ''); return '?' })
    else params.push(...list.map((a) => given[a.replace(/^\$/, '')] ?? ''))
    if (/'\?'/.test(sql)) return { agent: null, error: 'SQL : enlève les apostrophes autour de chaque ?, sinon c’est un simple point d’interrogation' }
    if ((sql.match(/\?/g) ?? []).length !== list.length) return { agent: null, error: 'SQL : autant de ? que de valeurs dans execute, ni plus ni moins' }
  }
  const fetch = php.lastIndexOf(`$${name}->fetch(`)
  if (fetch < 0) return { agent: null, error: `PHP : $${name}->fetch() a disparu` }
  if (fetch < ready) return { agent: null, error: 'PHP : fetch lit la réponse trop tôt, avant execute' }
  try {
    const found = select(sql, 'agents', accounts(m), params)
    return { agent: found.length ? String(found[0]) : null, sql }
  } catch (e) {
    if (e instanceof SqlError) return { agent: null, error: `SQL : ${e.message}`, sql }
    throw e
  }
}

const COST: Record<string, number> = { 200: 1, 302: 1, 401: 10, 404: 8, 500: 12 }
const linesOf = (m: Machine, ip: string) => (readText(m, LOG) ?? '').split('\n').filter((l) => l.startsWith(`${ip} `) && l.includes('"GET /') && !l.includes('[12/Jan/2026'))
/** Ce que l'attaque a laissé dans les logs. Rien d'autre ne la trahit. */
export const noise = (m: Machine, ip: string) => Math.min(LIMIT, linesOf(m, ip).reduce((sum, l) => sum + (COST[l.match(/HTTP\/1\.1" (\d{3})/)?.[1] ?? ''] ?? 0), 0))
export const isEntry = (line: string, ip: string) => line.startsWith(`${ip} `) && /"GET \/connexion\.php\S* HTTP\/1\.1" 302 /.test(line)
const isOpen = (m: Machine, ip: string) => linesOf(m, ip).some((l) => /ouvrir=B\S* HTTP\/1\.1" 200/.test(l))

export function log(m: Machine, ip: string, target: string, status: number, size: number, agent: string, later = 0) {
  const at = new Date(Date.now() + later * 1000)
  const [, month, day, year, time] = at.toString().split(' ')
  const zone = at.toString().match(/GMT([+-]\d{4})/)?.[1] ?? '+0000'
  try {
    write(m, 'root', LOG, `${ip} - - [${day}/${month}/${year}:${time} ${zone}] "GET ${target.replace(/[\s"]/g, encodeURIComponent)} HTTP/1.1" ${status} ${size} "-" "${agent}"\n`, true)
  } catch (e) {
    messageOf(e) // Un log supprimé par le joueur n'empêche pas le site de répondre.
  }
}

/** La journée continue : l'entrée du joueur n'est plus la dernière ligne. */
function traffic(m: Machine, ip: string) {
  const lan = ip.replace(/\d+$/, '')
  const timo = accounts(m).find((a) => a.nom === 'timo')
  const pages: [string, number][] = [['/', 200], [`/connexion.php?nom=timo&code=${timo?.code}`, 302], ['/portes.php?ouvrir=A', 200], ['/', 200], ['/favicon.ico', 404], ['/portes.php', 200]]
  for (let i = 0; i < 18; i++) log(m, `${lan}${150 + (i % 5) * 9}`, pages[i % pages.length]![0], pages[i % pages.length]![1], 400 + i * 37, 'Mozilla/5.0 Firefox/128.0', 20 + i * 11)
}

export type Page = { status: number; html: string; /** Texte brut, à ne pas lire comme du HTML. */ plain?: boolean; /** Redirection. */ to?: string; flag?: 'open' | 'caught' }
const page = (status: number, title: string, body: string): Page => ({ status, html: `${LOGIN.slice(0, LOGIN.indexOf('</style>') + 8)}\n<h1>${title}</h1>\n${body}\n<p><a href="/">Retour</a></p>\n` })

function answer(m: Machine, ip: string, path: string, query: URLSearchParams): Page {
  const key = (toInt(ip) % 1e7).toString(36)
  if (path.includes('..')) return page(400, '400', '<p>Adresse refusée.</p>')
  const real = `${ROOT}${path === '/' ? '/index.html' : path}`
  let node
  try {
    node = get(m, 'root', real)
  } catch (e) {
    messageOf(e)
    return page(404, '404', '<p>Cette page n’existe pas.</p>')
  }
  if (node.type === 'dir') return { status: 200, html: `<h1>Index of ${escape(path)}</h1><ul>${namesIn(node).map((n) => `<li><a href="${escape(`${path.replace(/\/$/, '')}/${encodeURIComponent(n)}`)}">${escape(n)}</a></li>`).join('')}</ul>` }
  if (path === '/connexion.php') {
    const { agent, error, sql } = login(m, query.get('nom') ?? '', query.get('code') ?? '')
    if (error) return page(500, 'Erreur', `<p>${escape(error)}</p>${sql ? `<p>Requête envoyée :<br><code>${escape(sql)}</code></p>` : ''}`)
    if (agent === null) return page(401, 'Refusé', '<p>Nom ou code inconnu.</p>')
    return { ...doors(agent, key), status: 302, to: `/portes.php?session=${key}` }
  }
  if (path === '/portes.php') {
    if (query.get('session') !== key) return page(401, 'Refusé', '<p>Connecte-toi d’abord.</p>')
    const door = query.get('ouvrir')
    if (door === 'B') return { ...page(200, 'La porte B se lève', '<p>Personne ne t’a demandé qui tu es.</p>'), flag: 'open' }
    return doors(null, key, door)
  }
  if (path.endsWith('.php')) return page(500, 'Erreur', '<p>PHP : ce fichier ne tourne pas ici.</p>')
  return { status: 200, html: node.content, plain: !/\.html?$/.test(real) }
}
const doors = (agent: string | null, key: string, door?: string | null) =>
  page(200, agent ? `Bonjour ${escape(agent)}` : 'Portes du quai', `${door ? `<p>Porte ${escape(door)} : en panne.</p>` : ''}<p><a href="/portes.php?session=${key}&amp;ouvrir=B">Ouvrir la porte B</a></p><p><a href="/portes.php?session=${key}&amp;ouvrir=A">Ouvrir la porte A</a></p>`)

export function serve(m: Machine, ip: string, path: string, query: string, agent: string): Page {
  const res = answer(m, ip, path, new URLSearchParams(query))
  const was = isOpen(m, ip)
  log(m, ip, path + query, res.status, new TextEncoder().encode(res.html).length, agent)
  if (was) return res
  if (res.flag === 'open') traffic(m, ip)
  else if (noise(m, ip) >= LIMIT) {
    // Comme logrotate : l'ancien fichier est gardé, le nouveau repart vide.
    write(m, 'root', `${LOG}.1`, readText(m, LOG) ?? '')
    write(m, 'root', LOG, '')
    return { ...page(403, 'Bloqué', '<p>Trop de requêtes bizarres. Ton adresse est coupée.</p>'), flag: 'caught' }
  }
  return res
}

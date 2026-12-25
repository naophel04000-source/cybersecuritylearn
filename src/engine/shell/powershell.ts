import { sha256 } from '../crypto'
import { EVERYONE, groupOf, person, personOf, stamp, type Domain, type Obj, type Value } from '../domain'
import { now } from '../host'
import type { Machine, ShellOutput } from '../machine'
import { deviceById, type Network } from '../network'
import { run as network } from '../terminal'
import { ask, near, UsageError } from './context'
import { fail, get, isDir, join, list, messageOf, read, remove } from './files'

/** Un petit PowerShell : des commandes Verbe-Nom qui se passent des objets, comme le vrai. */
type Token = { kind: 'word' | 'text' | 'block' | 'hash' | 'pipe' | 'end' | 'comma'; text: string; raw: string }
type View = { as: 'table' | 'list' | 'text'; columns: string[] }
type Call = {
  m: Machine; d: Domain; net: Network; tokens: Token[]; input: Obj[]; piped: boolean; result: ShellOutput
  /** Valeurs d'un paramètre, absentes s'il n'a pas été écrit. */
  p: Record<string, string[] | undefined>
  /** Comment afficher ce que cette commande renvoie, si rien ne le change plus loin. */
  show: (as: View['as'], ...columns: string[]) => void
}
type Cmdlet = { about: string; example: string; /** Paramètres qu'on peut écrire sans leur nom, dans l'ordre. */ at?: string[]; /** Sans valeur. */ on?: string[]; /** Avec une valeur. */ with?: string[]; run: (c: Call) => Obj[] | void }

const usage = (message: string): never => {
  throw new UsageError(message)
}

// ——— Lire la ligne
function tokenize(input: string): Token[] {
  const tokens: Token[] = []
  const until = (from: number, open: string, close: string) => {
    let depth = 0
    for (let i = from; i < input.length; i++) if (input[i] === open) depth++
      else if (input[i] === close && !--depth) return i
    return fail(`Le signe de fin « ${close} » est manquant.`)
  }
  for (let i = 0; i < input.length; ) {
    const c = input[i]!
    if (/\s/.test(c)) { i++; continue }
    if (c === '|' || c === ';' || c === ',') { tokens.push({ kind: c === '|' ? 'pipe' : c === ';' ? 'end' : 'comma', text: c, raw: c }); i++; continue }
    if (c === '"' || c === "'") {
      const end = input.indexOf(c, i + 1)
      if (end < 0) fail(`Il manque le guillemet ${c} de fin.`)
      tokens.push({ kind: 'text', text: input.slice(i + 1, end), raw: input.slice(i, end + 1) })
      i = end + 1
      continue
    }
    if (c === '{' || (c === '@' && input[i + 1] === '{')) {
      const start = c === '{' ? i : i + 1
      const end = until(start, '{', '}')
      tokens.push({ kind: c === '{' ? 'block' : 'hash', text: input.slice(start + 1, end), raw: input.slice(i, end + 1) })
      i = end + 1
      continue
    }
    const word = input.slice(i).match(/^[^\s|;,{"']+/)?.[0] ?? c
    tokens.push({ kind: 'word', text: word, raw: word })
    i += word.length
  }
  return tokens
}

/** « Enabled -eq $false », « $_.Id -eq 4625 -and … » : vrai ou faux pour une ligne. */
function matches(source: string, row: Obj): boolean {
  const words = source.match(/\$_\.\w+|'[^']*'|"[^"]*"|\$\w+|-\w+|[()!]|[^\s()]+/g) ?? []
  let i = 0
  const value = (): Value | undefined => {
    const w = words[i++] ?? usage('il manque une valeur à comparer')
    if (/^['"]/.test(w)) return w.slice(1, -1)
    if (/^\$(true|false)$/i.test(w)) return /true/i.test(w)
    if (/^\$null$/i.test(w)) return undefined
    const key = keyOf(row, w.replace(/^\$_\./, ''))
    return key ? row[key] : w.startsWith('$_.') ? undefined : w
  }
  const text = (v: Value | undefined) => String(v ?? '').toLowerCase()
  const number = (v: Value | undefined) => { const at = stamp(String(v)); return Number.isNaN(at) ? Number(v) : at }
  const compare = (): boolean => {
    const a = value()
    const op = words[i]?.toLowerCase()
    if (!op?.startsWith('-') || ['-and', '-or'].includes(op)) return !!a
    i++
    const b = value()
    const like = () => new RegExp(`^${text(b).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`).test(text(a))
    const ops: Record<string, () => boolean> = {
      '-eq': () => text(a) === text(b), '-ne': () => text(a) !== text(b), '-like': like, '-notlike': () => !like(), '-match': () => text(a).includes(text(b)), '-notmatch': () => !text(a).includes(text(b)),
      '-gt': () => number(a) > number(b), '-ge': () => number(a) >= number(b), '-lt': () => number(a) < number(b), '-le': () => number(a) <= number(b), '-contains': () => Array.isArray(a) && a.some((x) => text(x) === text(b)),
    }
    return (ops[op] ?? usage(`« ${op} » n’est pas une comparaison. Essaie -eq, -ne ou -like`))()
  }
  const not = (): boolean => {
    if (words[i] === '!' || words[i]?.toLowerCase() === '-not') { i++; return !not() }
    if (words[i] !== '(') return compare()
    i++
    const inner = or()
    if (words[i++] !== ')') usage('il manque une parenthèse')
    return inner
  }
  const and = (): boolean => { let ok = not(); while (words[i]?.toLowerCase() === '-and') { i++; ok = not() && ok } return ok }
  const or = (): boolean => { let ok = and(); while (words[i]?.toLowerCase() === '-or') { i++; ok = and() || ok } return ok }
  const ok = or()
  if (i < words.length) usage(`« ${words[i]} » n’est pas à sa place`)
  return ok
}
const keyOf = (row: Obj, name: string) => Object.keys(row).find((k) => k.toLowerCase() === name.toLowerCase())
const cell = (v: Value | undefined): string => (typeof v === 'boolean' ? (v ? 'True' : 'False') : Array.isArray(v) ? `{${v.join(', ')}}` : String(v ?? ''))

/** Range les mots de la ligne dans les paramètres de la commande. */
function bind(name: string, { at = [], on = [], with: more = [] }: Cmdlet, tokens: Token[]): Call['p'] {
  const p: Call['p'] = {}
  const own = [...at, ...on, ...more]
  const common = ['Confirm', 'Force', 'Verbose', 'ErrorAction', 'Server']
  const free = [...at]
  let current: string | null = null
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    const [, asked, glued] = (t.kind === 'word' && t.text.match(/^-([A-Za-z]\w*)(?::(.*))?$/)) || []
    if (asked) {
      if (current) usage(`il manque une valeur après -${current}`)
      const starts = (k: string) => k.toLowerCase().startsWith(asked.toLowerCase())
      const exact = [...own, ...common].find((k) => k.toLowerCase() === asked.toLowerCase())
      const close = own.some(starts) ? own.filter(starts) : common.filter(starts)
      const param = exact ?? (close.length === 1 ? close[0]! : usage(`${name} n’a pas de paramètre « ${asked} »`))
      free.splice(0, free.length, ...free.filter((f) => f !== param))
      if (glued !== undefined) p[param] = [glued]
      else if ([...on, 'Force', 'Verbose', 'Confirm'].includes(param)) p[param] = ['$true']
      else current = param
      continue
    }
    const values = [t.text]
    while (tokens[i + 1]?.kind === 'comma') {
      values.push((tokens[i + 2] ?? usage('il manque un mot après la virgule')).text)
      i += 2
    }
    p[current ?? free.shift() ?? usage(`« ${t.raw} » est en trop. Un nom avec des espaces se met entre guillemets`)] = values
    current = null
  }
  if (current) usage(`il manque une valeur après -${current}`)
  return p
}

const one = (c: Call, name: string) => c.p[name]?.[0]
const need = (c: Call, name: string, what: string) => one(c, name) ?? usage(`il manque ${what}`)
const bool = (v: string) => (/^\$?(true|1)$/i.test(v) ? true : /^\$?(false|0)$/i.test(v) ? false : usage(`« ${v} » : écris $true ou $false`))
const say = (r: ShellOutput, ...texts: string[]) => texts.forEach((text) => r.lines.push({ text }))
const date = () => now().toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '')

const lost = (id: string) => `Impossible de trouver un objet avec l’identité « ${id} » dans quai9.lan`
const account = (c: Call, id: string) => personOf(c.d, id) ?? fail(lost(id))
const group = (c: Call, id: string) => groupOf(c.d, id) ?? fail(`${lost(id)}${id.includes(' ') || !c.d.groups.some((g) => g.Name.toLowerCase().startsWith(id.toLowerCase())) ? '' : '. Un nom avec des espaces se met entre guillemets'}`)
/** Les comptes visés : écrits sur la ligne, ou reçus par le tube. */
const targets = (c: Call) => (c.p.Identity ?? (c.piped ? c.input.map((r) => cell(r.SamAccountName)) : usage('il manque le compte'))).map((id) => account(c, id))
/** Les gestes qui coupent un accès demandent d'abord confirmation, comme le vrai. */
function confirm(c: Call, what: string, then: (result: ShellOutput) => void) {
  if (one(c, 'Force') || one(c, 'Confirm')?.toLowerCase() === '$false') return then(c.result)
  say(c.result, 'Confirmer', what)
  ask(c.m, '[O] Oui  [N] Non  (par défaut : O) : ', false, (text, result) => { if (!/^n/i.test(text.trim())) then(result) })
}
const secret = (c: Call, label: string, then: (text: string, result: ShellOutput) => void) => ask(c.m, label, true, then)
const strong = (d: Domain, text: string) => text.length >= d.policy.MinPasswordLength && (!d.policy.ComplexityEnabled || [/[a-zà-ÿ]/, /[A-ZÀ-Ý]/, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(text)).length > 2)

const BASE = ['DistinguishedName', 'Enabled', 'Name', 'SamAccountName']
const userRow = (u: Domain['users'][number]): Obj => ({ DistinguishedName: `CN=${u.Name},OU=${u.Department},DC=quai9,DC=lan`, ...u, UserPrincipalName: `${u.SamAccountName}@quai9.lan` })
/** `-Properties` ajoute des colonnes à celles de base. */
// shortcut: les autres colonnes existent quand même derrière un tube, alors que le vrai les laisserait vides.
const widen = (c: Call, rows: Obj[], base: string[], as: View['as']) => {
  const asked = c.p.Properties ?? []
  c.show(as, ...(asked.includes('*') ? Object.keys(rows[0] ?? {}) : [...base, ...asked.map((a) => keyOf(rows[0] ?? {}, a) ?? a).filter((a) => !base.includes(a))]))
  return rows
}
const toggled = (c: Call, change: (u: Domain['users'][number]) => void) => void targets(c).forEach(change)
const filtered = (c: Call, rows: Obj[]) => { const f = need(c, 'Filter', 'un nom, ou -Filter *'); return f === '*' ? rows : rows.filter((r) => matches(f, r)) }

// ——— Fichiers : « C:\Users\admin » est /Users/admin sur le disque.
const windowsPath = (path: string) => `C:${path.replace(/\//g, '\\')}`
function diskPath(m: Machine, path: string): string {
  const parts = path.replace(/^[Cc]:/, '').replace(/^~/, m.home).replace(/\\/g, '/').split('/').filter(Boolean)
  let at = /^([Cc]:)?[\\/~]/.test(path) ? '/' : m.cwd
  for (const part of parts) {
    if (part === '.') continue
    if (part === '..') { at = at.slice(0, at.lastIndexOf('/')) || '/'; continue }
    // Windows ne distingue pas les majuscules.
    const real = (() => { try { return list(m, m.user, at).find((n) => n.toLowerCase() === part.toLowerCase()) } catch (e) { messageOf(e); return undefined } })()
    at = join(at, real ?? part)
  }
  return at
}
const onDisk = <T>(m: Machine, path: string, use: (real: string) => T): T => {
  const real = diskPath(m, path)
  try {
    return use(real)
  } catch (e) {
    messageOf(e)
    return fail(`Impossible de trouver le chemin d’accès « ${windowsPath(real)} », car il n’existe pas`)
  }
}

const EVENT_COLUMNS = ['TimeCreated', 'Id', 'Message']
export const CMDLETS: Record<string, Cmdlet> = {
  // Annuaire
  'Get-ADUser': { about: 'Affiche des comptes de l’annuaire. -Filter * les prend tous, -Properties ajoute des colonnes.', example: 'Get-ADUser -Filter * | Format-Table Name, Enabled', at: ['Identity'], with: ['Filter', 'Properties'], run: (c) => widen(c, c.p.Identity ? targets(c).map(userRow) : filtered(c, c.d.users.map(userRow)), BASE, 'list') },
  'Get-ADGroup': { about: 'Affiche des groupes de l’annuaire.', example: 'Get-ADGroup -Filter *', at: ['Identity'], with: ['Filter', 'Properties'], run: (c) => { const rows = c.d.groups.map(({ Name, Description }): Obj => ({ Name, Description })); c.show('table', 'Name', 'Description'); return c.p.Identity ? [rows[c.d.groups.indexOf(group(c, one(c, 'Identity')!))]!] : filtered(c, rows) } },
  'Get-ADGroupMember': { about: 'Affiche les membres d’un groupe.', example: 'Get-ADGroupMember "Admins du domaine"', at: ['Identity'], run: (c) => { c.show('table', 'Name', 'SamAccountName', 'Title'); return group(c, need(c, 'Identity', 'le nom du groupe')).members.map((id) => userRow(account(c, id))) } },
  'Get-ADPrincipalGroupMembership': { about: 'Affiche les groupes d’un compte.', example: 'Get-ADPrincipalGroupMembership lea', at: ['Identity'], run: (c) => { const [u] = targets(c); c.show('table', 'Name', 'Description'); return [{ Name: 'Utilisateurs du domaine', Description: 'Tous les comptes' }, ...c.d.groups.filter((g) => g.members.includes(u!.SamAccountName)).map(({ Name, Description }) => ({ Name, Description }))] } },
  'Add-ADGroupMember': { about: 'Ajoute un compte à un groupe.', example: 'Add-ADGroupMember Quai timo', at: ['Identity', 'Members'], run: (c) => { const g = group(c, need(c, 'Identity', 'le nom du groupe')); for (const id of c.p.Members ?? usage('il manque le compte à ajouter')) { const { SamAccountName } = account(c, id); if (!g.members.includes(SamAccountName)) g.members.push(SamAccountName) } } },
  'Remove-ADGroupMember': { about: 'Retire un compte d’un groupe. Le compte, lui, reste.', example: 'Remove-ADGroupMember "Admins du domaine" timo', at: ['Identity', 'Members'], run: (c) => {
    const g = group(c, need(c, 'Identity', 'le nom du groupe'))
    const ids = (c.p.Members ?? usage('il manque le compte à retirer')).map((id) => account(c, id).SamAccountName)
    const absent = ids.find((id) => !g.members.includes(id))
    if (absent) fail(`Le compte « ${absent} » n’est pas membre du groupe`)
    confirm(c, `Retirer ${ids.join(', ')} du groupe « ${g.Name} » ?`, () => { g.members = g.members.filter((id) => !ids.includes(id)) })
  } },
  'New-ADUser': { about: 'Crée un compte. Sans mot de passe, il naît désactivé.', example: 'New-ADUser -Name "Sami" -SamAccountName sami', at: ['Name'], with: ['SamAccountName', 'Department', 'Title'], run: (c) => {
    const name = need(c, 'Name', 'le nom')
    const sam = one(c, 'SamAccountName') ?? name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    if (personOf(c.d, sam)) fail('Le compte spécifié existe déjà')
    c.d.users.push(person(sam, name, one(c, 'Title') ?? '', one(c, 'Department') ?? 'Users', { Enabled: false, PasswordLastSet: '', LastLogonDate: '', Created: date() }))
  } },
  'Remove-ADUser': { about: 'Supprime un compte pour de bon, avec ses droits et son histoire.', example: 'Remove-ADUser sami', at: ['Identity'], run: (c) => { const gone = targets(c).map((u) => u.SamAccountName); confirm(c, `Supprimer ${gone.join(', ')} ? C’est définitif.`, () => { c.d.users = c.d.users.filter((u) => !gone.includes(u.SamAccountName)); for (const g of c.d.groups) g.members = g.members.filter((id) => !gone.includes(id)) }) } },
  'Set-ADUser': { about: 'Change un réglage d’un compte.', example: 'Set-ADUser lea -ChangePasswordAtLogon $true', at: ['Identity'], with: ['ChangePasswordAtLogon', 'PasswordNeverExpires', 'Enabled', 'Title', 'Department'], run: (c) => toggled(c, (u) => { for (const key of ['ChangePasswordAtLogon', 'PasswordNeverExpires', 'Enabled'] as const) if (one(c, key)) u[key] = bool(one(c, key)!); for (const key of ['Title', 'Department'] as const) u[key] = one(c, key) ?? u[key] }) },
  'Set-ADAccountPassword': { about: 'Change un mot de passe. -Reset en met un nouveau sans demander l’ancien.', example: 'Set-ADAccountPassword lea -Reset', at: ['Identity'], on: ['Reset'], run: (c) => {
    const [u] = targets(c)
    if (!one(c, 'Reset')) usage('sans l’ancien mot de passe, ajoute -Reset')
    secret(c, `Nouveau mot de passe de ${u!.Name} : `, (text) => secret(c, 'Répète-le : ', (again, result) => {
      if (text !== again) return void result.lines.push({ text: 'Set-ADAccountPassword : Les mots de passe ne correspondent pas.', tone: 'error' })
      if (!strong(c.d, text)) return void result.lines.push({ text: 'Set-ADAccountPassword : Le mot de passe ne respecte pas la stratégie du domaine.', tone: 'error' }, { text: `Il faut ${c.d.policy.MinPasswordLength} caractères au moins${c.d.policy.ComplexityEnabled ? ', avec trois sortes parmi : minuscule, majuscule, chiffre, signe' : ''}.`, tone: 'help' })
      u!.PasswordLastSet = date()
    }))
  } },
  'Disable-ADAccount': { about: 'Désactive un compte : il existe toujours, mais n’ouvre plus rien.', example: 'Disable-ADAccount timo', at: ['Identity'], run: (c) => toggled(c, (u) => { u.Enabled = false }) },
  'Enable-ADAccount': { about: 'Active un compte.', example: 'Enable-ADAccount timo', at: ['Identity'], run: (c) => toggled(c, (u) => { if (!u.PasswordLastSet) fail('Ce compte n’a pas encore de mot de passe. D’abord : Set-ADAccountPassword'); u.Enabled = true }) },
  'Unlock-ADAccount': { about: 'Déverrouille un compte bloqué par trop d’essais.', example: 'Unlock-ADAccount lea', at: ['Identity'], run: (c) => toggled(c, (u) => { u.LockedOut = false }) },
  'Search-ADAccount': { about: 'Cherche les comptes verrouillés, désactivés ou oubliés.', example: 'Search-ADAccount -LockedOut', on: ['LockedOut', 'AccountDisabled', 'AccountInactive', 'PasswordNeverExpires', 'UsersOnly'], run: (c) => {
    const [mode] = ['LockedOut', 'AccountDisabled', 'AccountInactive', 'PasswordNeverExpires'].filter((k) => c.p[k])
    const keep: Record<string, (u: Domain['users'][number]) => boolean> = { LockedOut: (u) => u.LockedOut, AccountDisabled: (u) => !u.Enabled, AccountInactive: (u) => stamp(u.LastLogonDate) < stamp('01/10/2025 00:00:00'), PasswordNeverExpires: (u) => u.PasswordNeverExpires }
    c.show('table', 'Name', 'SamAccountName', 'Enabled', 'LastLogonDate')
    return c.d.users.filter(keep[mode ?? usage('il manque quoi chercher : -LockedOut, -AccountInactive…')]!).map(userRow)
  } },
  'Get-ADComputer': { about: 'Affiche les PC du domaine.', example: 'Get-ADComputer -Filter * -Properties OperatingSystem', at: ['Identity'], with: ['Filter', 'Properties'], run: (c) => widen(c, c.p.Identity ? [c.d.computers.find((r) => cell(r.Name).toLowerCase() === one(c, 'Identity')!.toLowerCase()) ?? fail(lost(one(c, 'Identity')!))] : filtered(c, c.d.computers), ['Name', 'Enabled'], 'table') },
  'Get-ADDomain': { about: 'Affiche la fiche du domaine.', example: 'Get-ADDomain', run: (c) => { c.show('list', 'DNSRoot', 'NetBIOSName', 'PDCEmulator'); return [{ DNSRoot: 'quai9.lan', NetBIOSName: 'QUAI9', PDCEmulator: 'ANNUAIRE.quai9.lan' }] } },
  'Get-ADDefaultDomainPasswordPolicy': { about: 'Affiche la règle des mots de passe du domaine.', example: 'Get-ADDefaultDomainPasswordPolicy', run: (c) => { c.show('list', 'ComplexityEnabled', 'LockoutThreshold', 'MaxPasswordAge', 'MinPasswordLength'); return [{ ...c.d.policy }] } },
  'Set-ADDefaultDomainPasswordPolicy': { about: 'Change la règle des mots de passe du domaine.', example: 'Set-ADDefaultDomainPasswordPolicy quai9.lan -MinPasswordLength 12', at: ['Identity'], with: ['MinPasswordLength', 'LockoutThreshold', 'ComplexityEnabled'], run: (c) => {
    if (need(c, 'Identity', 'le domaine : quai9.lan').toLowerCase() !== 'quai9.lan') fail(lost(one(c, 'Identity')!))
    for (const key of ['MinPasswordLength', 'LockoutThreshold'] as const) if (one(c, key)) c.d.policy[key] = /^\d{1,3}$/.test(one(c, key)!) ? Number(one(c, key)) : usage(`-${key} attend un nombre`)
    if (one(c, 'ComplexityEnabled')) c.d.policy.ComplexityEnabled = bool(one(c, 'ComplexityEnabled')!)
  } },
  'Get-GPO': { about: 'Affiche les stratégies de groupe : des réglages envoyés à tous les PC.', example: 'Get-GPO -All', at: ['Name'], on: ['All'], run: (c) => { c.show('table', 'DisplayName', 'GpoStatus', 'Description'); return c.p.All ? c.d.gpos : c.d.gpos.filter((g) => cell(g.DisplayName).toLowerCase() === need(c, 'Name', 'un nom, ou -All').toLowerCase()) } },
  // Journal
  'Get-WinEvent': { about: 'Lit le journal de Windows, le plus récent d’abord. Ici, compte et adresse ont leur colonne ; en vrai, ils sont dans Message.', example: 'Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4625}', with: ['LogName', 'MaxEvents', 'FilterHashtable'], run: (c) => {
    const hash = Object.fromEntries((one(c, 'FilterHashtable') ?? '').split(/[;\n]/).map((x) => x.split('=').map((y) => y.trim().replace(/^['"]|['"]$/g, ''))).filter(([k]) => k).map(([k, v = '']) => [k!.toLowerCase(), v]))
    const log = hash.logname ?? one(c, 'LogName') ?? usage('il manque -LogName Security')
    if (log.toLowerCase() !== 'security') fail(`Aucun journal « ${log} » ici. Essaie Security`)
    const ids = hash.id?.split(',').map((x) => x.trim())
    const found = c.d.events.filter((e) => !ids || ids.includes(String(e.Id))).toSorted((a, b) => stamp(cell(b.TimeCreated)) - stamp(cell(a.TimeCreated)))
    if (!found.length) fail('Aucun événement trouvé correspondant aux critères spécifiés')
    c.show('table', ...EVENT_COLUMNS)
    return found.slice(0, Number(one(c, 'MaxEvents') ?? Infinity))
  } },
  // Système
  'Get-Service': { about: 'Affiche les services et leur état.', example: 'Get-Service | Where-Object Status -eq Stopped', at: ['Name'], run: (c) => { c.show('table', 'Status', 'Name', 'DisplayName'); return c.p.Name ? c.p.Name.map((n) => service(c, n)) : c.d.services } },
  'Start-Service': { about: 'Démarre un service.', example: 'Start-Service wuauserv', at: ['Name'], run: (c) => serviceTo(c, 'Running') },
  'Stop-Service': { about: 'Arrête un service.', example: 'Stop-Service wuauserv', at: ['Name'], run: (c) => serviceTo(c, 'Stopped') },
  'Restart-Service': { about: 'Relance un service.', example: 'Restart-Service DNS', at: ['Name'], run: (c) => serviceTo(c, 'Running') },
  'Get-Process': { about: 'Affiche les programmes en cours.', example: 'Get-Process', at: ['Name'], run: (c) => { c.show('table', 'Id', 'CPU', 'ProcessName'); return [[4, '1,2', 'System'], [648, '3,4', 'lsass'], [1204, '0,8', 'dns'], [2310, '0,5', 'sshd'], [2988, '2,1', 'powershell']].map(([Id, CPU, ProcessName]) => ({ Id: Id!, CPU: CPU!, ProcessName: ProcessName! })).filter((p) => !c.p.Name || c.p.Name.includes(p.ProcessName as string)) } },
  'Get-ScheduledTask': { about: 'Affiche les tâches lancées à heure fixe.', example: 'Get-ScheduledTask | Format-List', at: ['TaskName'], run: (c) => { c.show('table', 'TaskName', 'State', 'Author'); return c.p.TaskName ? [task(c)] : c.d.tasks } },
  'Unregister-ScheduledTask': { about: 'Supprime une tâche planifiée.', example: 'Unregister-ScheduledTask MaTache', at: ['TaskName'], run: (c) => { const gone = task(c); confirm(c, `Supprimer la tâche « ${cell(gone.TaskName)} » ?`, () => { c.d.tasks = c.d.tasks.filter((t) => t !== gone) }) } },
  'Disable-ScheduledTask': { about: 'Met une tâche planifiée en pause.', example: 'Disable-ScheduledTask MaTache', at: ['TaskName'], run: (c) => { task(c).State = 'Disabled' } },
  // Partages
  'Get-SmbShare': { about: 'Affiche les dossiers partagés.', example: 'Get-SmbShare', at: ['Name'], run: (c) => { c.show('table', 'Name', 'Path', 'Description'); return (c.p.Name ? [share(c)] : c.d.shares).map(({ Name, Path, Description }) => ({ Name, Path, Description })) } },
  'Get-SmbShareAccess': { about: 'Affiche qui a accès à un partage, et avec quel droit.', example: 'Get-SmbShareAccess Compta', at: ['Name'], run: (c) => { c.show('table', 'Name', 'AccountName', 'AccessRight'); return (c.p.Name || !c.piped ? [share(c)] : c.d.shares.filter((s) => c.input.some((r) => r.Name === s.Name))).flatMap((s) => s.access.map((a) => ({ Name: s.Name, ...a }))) } },
  'Revoke-SmbShareAccess': { about: 'Retire un accès à un partage.', example: 'Revoke-SmbShareAccess Compta -AccountName "Tout le monde"', at: ['Name', 'AccountName'], run: (c) => { const s = share(c); const who = need(c, 'AccountName', '-AccountName, et qui retirer'); const a = s.access.find((x) => x.AccountName.toLowerCase() === who.toLowerCase()) ?? fail(`« ${who} » n’a aucun accès à ${s.Name}`); confirm(c, `Retirer « ${a.AccountName} » du partage ${s.Name} ?`, () => { s.access = s.access.filter((x) => x !== a) }) } },
  'Grant-SmbShareAccess': { about: 'Donne un accès à un partage : Read, Change ou Full.', example: 'Grant-SmbShareAccess Compta -AccountName Compta -AccessRight Change', at: ['Name', 'AccountName', 'AccessRight'], run: (c) => {
    const s = share(c)
    const who = need(c, 'AccountName', '-AccountName, et à qui le donner')
    const right = ['Read', 'Change', 'Full'].find((r) => r.toLowerCase() === need(c, 'AccessRight', '-AccessRight : Read, Change ou Full').toLowerCase()) ?? usage('le droit est Read, Change ou Full')
    const name = who.toLowerCase() === EVERYONE.toLowerCase() ? EVERYONE : groupOf(c.d, who)?.Name ?? personOf(c.d, who)?.SamAccountName ?? fail(lost(who))
    confirm(c, `Donner ${right} à « ${name} » sur ${s.Name} ?`, () => { s.access = [...s.access.filter((x) => x.AccountName !== name), { AccountName: name, AccessRight: right }] })
  } },
  'Get-SmbServerConfiguration': { about: 'Affiche les réglages du partage de fichiers.', example: 'Get-SmbServerConfiguration', run: (c) => { c.show('list', 'EnableSMB1Protocol', 'EnableSMB2Protocol'); return [{ EnableSMB1Protocol: c.d.smb1, EnableSMB2Protocol: true }] } },
  'Set-SmbServerConfiguration': { about: 'Change les réglages du partage de fichiers.', example: 'Set-SmbServerConfiguration -EnableSMB1Protocol $false', with: ['EnableSMB1Protocol'], run: (c) => { const to = bool(need(c, 'EnableSMB1Protocol', '-EnableSMB1Protocol $false')); confirm(c, `Mettre EnableSMB1Protocol à ${cell(to)} ?`, () => { c.d.smb1 = to }) } },
  // Protection
  'Get-MpComputerStatus': { about: 'Affiche l’état de l’antivirus.', example: 'Get-MpComputerStatus', run: (c) => { c.show('list', 'AntivirusEnabled', 'RealTimeProtectionEnabled', 'AntivirusSignatureLastUpdated'); return [{ AntivirusEnabled: true, RealTimeProtectionEnabled: c.d.defender.realtime, AntivirusSignatureLastUpdated: '12/01/2026 05:10:00' }] } },
  'Get-MpPreference': { about: 'Affiche les réglages de l’antivirus, dont les dossiers qu’il ignore.', example: 'Get-MpPreference', run: (c) => { c.show('list', 'DisableRealtimeMonitoring', 'ExclusionPath'); return [{ DisableRealtimeMonitoring: !c.d.defender.realtime, ExclusionPath: c.d.defender.exclusions }] } },
  'Set-MpPreference': { about: 'Change un réglage de l’antivirus.', example: 'Set-MpPreference -DisableRealtimeMonitoring $false', with: ['DisableRealtimeMonitoring'], run: (c) => { c.d.defender.realtime = !bool(need(c, 'DisableRealtimeMonitoring', '-DisableRealtimeMonitoring $false')) } },
  'Remove-MpPreference': { about: 'Retire un dossier de la liste que l’antivirus ignore.', example: 'Remove-MpPreference -ExclusionPath C:\\Dossier', with: ['ExclusionPath'], run: (c) => { const path = need(c, 'ExclusionPath', '-ExclusionPath, et le dossier'); const { defender } = c.d; if (!defender.exclusions.some((x) => x.toLowerCase() === path.toLowerCase())) fail(`« ${path} » n’est pas dans la liste`); defender.exclusions = defender.exclusions.filter((x) => x.toLowerCase() !== path.toLowerCase()) } },
  'Start-MpScan': { about: 'Lance une analyse antivirus.', example: 'Start-MpScan -ScanType QuickScan', with: ['ScanType'], run: (c) => {
    const { defender: v } = c.d
    // Un dossier exclu n'est jamais regardé : c'est tout l'intérêt de l'y cacher.
    v.threats = [...v.threats, ...v.hidden.filter((t) => !v.threats.includes(t) && !v.exclusions.some((x) => t.Resources.toLowerCase().startsWith(x.toLowerCase())))]
    const n = v.threats.length
    // Le vrai se tait, et prévient par une notification.
    say(c.result, n ? `Analyse terminée : ${n} menace${n > 1 ? 's' : ''} trouvée${n > 1 ? 's' : ''}. Get-MpThreat les affiche.` : 'Analyse terminée : aucune menace trouvée.')
  } },
  'Get-MpThreat': { about: 'Affiche ce que l’antivirus a trouvé.', example: 'Get-MpThreat', run: (c) => { c.show('list', 'ThreatName', 'Resources'); return c.d.defender.threats.map((t) => ({ ...t })) } },
  'Remove-MpThreat': { about: 'Supprime ce que l’antivirus a trouvé.', example: 'Remove-MpThreat', run: (c) => {
    const { defender: v } = c.d
    for (const t of v.threats) try { remove(c.m, c.m.user, diskPath(c.m, t.Resources)) } catch (e) { messageOf(e) }
    v.hidden = v.hidden.filter((t) => !v.threats.some((x) => x.Resources === t.Resources))
    v.threats = []
  } },
  'New-NetFirewallRule': { about: 'Ajoute une règle au pare-feu de Windows.', example: 'New-NetFirewallRule -DisplayName "Bloque" -Direction Inbound -RemoteAddress 198.51.100.9 -Action Block', at: ['DisplayName'], with: ['Direction', 'RemoteAddress', 'Action', 'Protocol', 'LocalPort'], run: (c) => {
    const row: Obj = { DisplayName: need(c, 'DisplayName', '-DisplayName, un nom pour la règle'), Direction: one(c, 'Direction') ?? 'Inbound', Action: one(c, 'Action') ?? 'Allow', RemoteAddress: one(c, 'RemoteAddress') ?? 'Any', LocalPort: one(c, 'LocalPort') ?? 'Any' }
    for (const [key, ok] of [['Direction', ['Inbound', 'Outbound']], ['Action', ['Block', 'Allow']]] as const) row[key] = ok.find((v) => v.toLowerCase() === cell(row[key]).toLowerCase()) ?? usage(`-${key} attend ${ok.join(' ou ')}`)
    c.d.firewall.push(row)
    c.show('list', 'DisplayName', 'Direction', 'RemoteAddress', 'Action')
    return [row]
  } },
  'Get-NetFirewallRule': { about: 'Affiche les règles ajoutées au pare-feu.', example: 'Get-NetFirewallRule', run: (c) => { c.show('table', 'DisplayName', 'Direction', 'RemoteAddress', 'Action'); return c.d.firewall } },
  'Remove-NetFirewallRule': { about: 'Supprime une règle du pare-feu.', example: 'Remove-NetFirewallRule -DisplayName "Bloque"', at: ['DisplayName'], run: (c) => { const name = need(c, 'DisplayName', 'le nom de la règle'); if (!c.d.firewall.some((r) => r.DisplayName === name)) fail(`Aucune règle « ${name} »`); c.d.firewall = c.d.firewall.filter((r) => r.DisplayName !== name) } },
  // Fichiers
  'Get-ChildItem': { about: 'Liste un dossier. dir et ls marchent aussi.', example: 'Get-ChildItem C:\\Users', at: ['Path'], on: ['Recurse', 'Hidden'], run: (c) => {
    const path = one(c, 'Path') ?? '.'
    c.show('table', 'Mode', 'Length', 'Name')
    return onDisk(c.m, path, (real) => list(c.m, c.m.user, real).map((Name) => { const node = get(c.m, c.m.user, join(real, Name)); return { Mode: node.type === 'dir' ? 'd----' : '-a---', Length: node.type === 'dir' ? '' : new TextEncoder().encode(node.content).length, Name } }))
  } },
  'Get-Content': { about: 'Affiche un fichier. cat et type marchent aussi.', example: 'Get-Content lisez-moi.txt', at: ['Path'], run: (c) => { const path = need(c, 'Path', 'le fichier'); if (isDir(c.m, c.m.user, diskPath(c.m, path))) fail(`« ${path} » est un dossier. Pour le lister : Get-ChildItem`); return text(c, ...onDisk(c.m, path, (real) => read(c.m, c.m.user, real)).replace(/\n$/, '').split('\n')) } },
  'Set-Location': { about: 'Change de dossier. cd marche aussi.', example: 'Set-Location Documents', at: ['Path'], run: (c) => { const real = one(c, 'Path') ? diskPath(c.m, one(c, 'Path')!) : c.m.home; if (!isDir(c.m, c.m.user, real)) fail(`Impossible de trouver le chemin d’accès « ${windowsPath(real)} », car il n’existe pas`); c.m.cwd = real } },
  'Get-Location': { about: 'Affiche le dossier où tu es.', example: 'Get-Location', run: (c) => text(c, windowsPath(c.m.cwd)) },
  'Remove-Item': { about: 'Supprime un fichier.', example: 'Remove-Item essai.txt', at: ['Path'], on: ['Recurse'], run: (c) => onDisk(c.m, need(c, 'Path', 'le fichier'), (real) => { get(c.m, c.m.user, real); remove(c.m, c.m.user, real) }) },
  'Get-FileHash': { about: 'Calcule l’empreinte SHA-256 d’un fichier.', example: 'Get-FileHash lisez-moi.txt', at: ['Path'], run: (c) => { c.show('list', 'Algorithm', 'Hash', 'Path'); return onDisk(c.m, need(c, 'Path', 'le fichier'), (real) => [{ Algorithm: 'SHA256', Hash: sha256(read(c.m, c.m.user, real)).toUpperCase(), Path: windowsPath(real) }]) } },
  // Derrière un tube
  'Where-Object': { about: 'Garde les lignes qui remplissent une condition.', example: 'Get-ADUser -Filter * | Where-Object Enabled -eq $false', run: (c) => { const [first] = c.tokens; const test = first?.kind === 'block' ? first.text : c.tokens.map((t) => t.raw).join(' ') || usage('il manque la condition'); return c.input.filter((r) => matches(test, r)) } },
  'Select-Object': { about: 'Garde quelques colonnes, ou les premières lignes avec -First.', example: 'Get-ADUser -Filter * | Select-Object Name, Enabled', at: ['Property'], with: ['First', 'Last', 'ExpandProperty'], on: ['Unique'], run: (c) => {
    const rows = c.p.First ? c.input.slice(0, Number(one(c, 'First'))) : c.p.Last ? c.input.slice(-Number(one(c, 'Last'))) : c.input
    if (c.p.ExpandProperty) return text(c, ...rows.flatMap((r) => { const v = r[keyOf(r, one(c, 'ExpandProperty')!) ?? '']; return Array.isArray(v) ? v : [cell(v)] }))
    if (c.p.Property && !c.p.Property.includes('*')) c.show(c.p.Property.length > 4 ? 'list' : 'table', ...c.p.Property)
    return rows
  } },
  'Sort-Object': { about: 'Trie les lignes selon une colonne. -Descending : du plus grand au plus petit.', example: 'Get-Service | Sort-Object Status', at: ['Property'], on: ['Descending'], run: (c) => {
    const by = one(c, 'Property')
    const at = (r: Obj) => cell(r[keyOf(r, by ?? Object.keys(r)[0]!) ?? ''])
    const value = (r: Obj) => { const day = stamp(at(r)); return Number.isNaN(day) ? (at(r) === '' ? NaN : Number(at(r))) : day }
    return c.input.toSorted((a, b) => (Number.isNaN(value(a)) || Number.isNaN(value(b)) ? at(a).localeCompare(at(b), 'fr') : value(a) - value(b)) * (c.p.Descending ? -1 : 1))
  } },
  'Group-Object': { about: 'Regroupe les lignes qui ont la même valeur, et les compte.', example: 'Get-Service | Group-Object Status', at: ['Property'], on: ['NoElement'], run: (c) => {
    const by = need(c, 'Property', 'la colonne à regrouper')
    const count = new Map<string, number>()
    for (const r of c.input) { const v = cell(r[keyOf(r, by) ?? '']); count.set(v, (count.get(v) ?? 0) + 1) }
    c.show('table', 'Count', 'Name')
    return [...count].map(([Name, Count]) => ({ Count, Name }))
  } },
  'Measure-Object': { about: 'Compte les lignes.', example: 'Get-ADUser -Filter * | Measure-Object', on: ['Line'], run: (c) => { c.show('list', 'Count'); return [{ Count: c.input.length }] } },
  'Format-Table': { about: 'Affiche en tableau les colonnes choisies.', example: 'Get-ADUser -Filter * | Format-Table Name, Enabled', at: ['Property'], on: ['AutoSize', 'Wrap'], run: (c) => { if (c.p.Property) c.show('table', ...c.p.Property); else c.show('table'); return c.input } },
  'Format-List': { about: 'Affiche une colonne par ligne : utile quand le tableau coupe.', example: 'Get-ScheduledTask | Format-List', at: ['Property'], run: (c) => { c.show('list', ...(c.p.Property && !c.p.Property.includes('*') ? c.p.Property : Object.keys(c.input[0] ?? {}))); return c.input } },
  'Select-String': { about: 'Garde les lignes qui contiennent un mot, comme grep.', example: 'Get-Content lisez-moi.txt | Select-String domaine', at: ['Pattern', 'Path'], run: (c) => { const word = need(c, 'Pattern', 'le mot à chercher').toLowerCase(); return (c.p.Path ? text(c, ...onDisk(c.m, one(c, 'Path')!, (real) => read(c.m, c.m.user, real)).split('\n')) : c.input).filter((r) => Object.values(r).some((v) => cell(v).toLowerCase().includes(word))) } },
  // Aide
  'Get-Help': { about: 'Explique une commande.', example: 'Get-Help Get-ADUser', at: ['Name'], run: (c) => {
    const name = one(c, 'Name')
    if (!name) return text(c, 'Une commande s’écrit Verbe-Nom : Get lit, Set change, New crée, Remove supprime.', 'Get-Help <commande> : explication et exemple', 'Get-Command *AD* : cherche une commande')
    const real = resolve(name) ?? fail(`Aucune aide pour « ${name} »`)
    return text(c, `${real} : ${CMDLETS[real]!.about}`, `Exemple : ${CMDLETS[real]!.example}`)
  } },
  'Get-Command': { about: 'Cherche une commande par un bout de son nom.', example: 'Get-Command *AD*', at: ['Name'], run: (c) => { c.show('table', 'Name', 'About'); return Object.entries(CMDLETS).map(([Name, { about }]) => ({ Name, About: about.split(/[.:]/)[0]! })).filter((r) => !c.p.Name || matches(`Name -like '${one(c, 'Name')}'`, r)) } },
  'Get-Date': { about: 'Affiche la date et l’heure.', example: 'Get-Date', run: (c) => text(c, date()) },
  'Get-History': { about: 'Liste tes commandes précédentes.', example: 'Get-History', run: (c) => { c.show('table', 'Id', 'CommandLine'); return c.m.history.map((CommandLine, i) => ({ Id: i + 1, CommandLine })) } },
  'Clear-Host': { about: 'Efface l’écran.', example: 'Clear-Host', run: (c) => { c.result.clear = true; c.result.lines = [] } },
  whoami: { about: 'Affiche ton compte.', example: 'whoami', run: (c) => text(c, `quai9\\${c.m.user}`) },
  hostname: { about: 'Affiche le nom de la machine.', example: 'hostname', run: (c) => text(c, c.m.hostname) },
  ipconfig: { about: 'Affiche l’adresse de la machine.', example: 'ipconfig', at: ['What'], run: (c) => { const { nics: [nic], gateway } = deviceById(c.net, c.m.device); return text(c, 'Carte Ethernet Ethernet :', `   Adresse IPv4. . . . . . . . . . . : ${nic!.ip}`, '   Masque de sous-réseau. . . . . . : 255.255.255.0', `   Passerelle par défaut. . . . . . : ${gateway ?? ''}`) } },
  ping: { about: 'Demande à une machine si elle répond.', example: 'ping 192.168.1.1', at: ['To'], run: (c) => text(c, ...network(c.net, c.m.device, `ping ${need(c, 'To', 'l’adresse')}`).lines.map((l) => l.text)) },
  gpupdate: { about: 'Applique tout de suite les stratégies de groupe.', example: 'gpupdate /force', at: ['How'], run: (c) => text(c, 'Mise à jour de la stratégie…', 'La mise à jour de la stratégie utilisateur s’est terminée sans erreur.', 'La mise à jour de la stratégie d’ordinateur s’est terminée sans erreur.') },
  exit: { about: 'Ferme la connexion.', example: 'exit', run: (c) => { c.result.exit = true } },
}
const text = (c: Call, ...lines: string[]): Obj[] => { c.show('text', 'Line'); return lines.map((Line) => ({ Line })) }
const service = (c: Call, name: string) => c.d.services.find((s) => [s.Name, s.DisplayName].some((n) => cell(n).toLowerCase() === name.toLowerCase())) ?? fail(`Impossible de trouver un service nommé « ${name} »`)
const serviceTo = (c: Call, Status: string) => void (c.p.Name?.map((n) => service(c, n)) ?? (c.piped ? c.input : usage('il manque le nom du service'))).forEach((s) => { service(c, cell(s.Name)).Status = Status })
const task = (c: Call) => { const name = one(c, 'TaskName') ?? (c.piped ? cell(c.input[0]?.TaskName) : usage('il manque le nom de la tâche')); return c.d.tasks.find((t) => cell(t.TaskName).toLowerCase() === name.toLowerCase()) ?? fail(`Aucune tâche nommée « ${name} »`) }
const share = (c: Call) => { const name = need(c, 'Name', 'le nom du partage'); return c.d.shares.find((s) => s.Name.toLowerCase() === name.toLowerCase()) ?? fail(`Aucun partage nommé « ${name} »`) }

const ALIASES: Record<string, string> = {
  dir: 'Get-ChildItem', ls: 'Get-ChildItem', gci: 'Get-ChildItem', cat: 'Get-Content', type: 'Get-Content', gc: 'Get-Content', cd: 'Set-Location', sl: 'Set-Location', pwd: 'Get-Location', rm: 'Remove-Item', del: 'Remove-Item',
  cls: 'Clear-Host', clear: 'Clear-Host', help: 'Get-Help', man: 'Get-Help', aide: 'Get-Help', history: 'Get-History', h: 'Get-History', ps: 'Get-Process', gsv: 'Get-Service', ft: 'Format-Table', fl: 'Format-List', select: 'Select-Object', where: 'Where-Object', '?': 'Where-Object', sort: 'Sort-Object', group: 'Group-Object', measure: 'Measure-Object', sls: 'Select-String', logout: 'exit',
}
/** Des commandes d'un autre terminal : on oriente au lieu de seulement refuser. */
const ELSEWHERE: Record<string, string> = {
  sudo: 'Ici, tu es déjà administrateur : tape la commande seule.', grep: 'Commande Linux. Sous PowerShell : Select-String, ou Where-Object', nano: 'Ce serveur se règle avec des commandes Set-…', systemctl: 'Commande Linux. Sous PowerShell : Get-Service, Start-Service', kill: 'Commande Linux. Ici, passe par Stop-Service',
  net: 'Ancienne commande. Aujourd’hui : Get-ADUser <compte>', wc: 'Commande Linux. Sous PowerShell : Measure-Object', head: 'Commande Linux. Sous PowerShell : Select-Object -First 5', uniq: 'Commande Linux. Sous PowerShell : Group-Object', id: 'Commande Linux. Sous PowerShell : whoami', ip: 'Commande Linux. Sous Windows : ipconfig', ssh: 'Tu es déjà sur l’annuaire. Pour repartir : exit', chmod: 'Commande Linux. Les partages se règlent avec Grant-SmbShareAccess', passwd: 'Commande Linux. Sous PowerShell : Set-ADAccountPassword <compte> -Reset', enable: 'Commande d’un switch. Pour quitter Windows : exit',
}
const resolve = (name: string) => Object.keys(CMDLETS).find((k) => k.toLowerCase() === (Object.hasOwn(ALIASES, name.toLowerCase()) ? ALIASES[name.toLowerCase()]! : name).toLowerCase())

// ——— Écrire le résultat
function print(rows: Obj[], { as, columns }: View, result: ShellOutput) {
  if (!rows.length) return
  if (as === 'text') return say(result, ...rows.map((r) => cell(r.Line)))
  const names = (columns.length ? columns : Object.keys(rows[0]!)).map((c) => keyOf(rows[0]!, c) ?? c)
  if (as === 'list') {
    const w = Math.max(...names.map((n) => n.length))
    return rows.forEach((r, i) => say(result, ...(i ? [''] : []), ...names.map((n) => `${n.padEnd(w)} : ${cell(r[n])}`)))
  }
  const widths = names.map((n) => Math.max(n.length, ...rows.map((r) => cell(r[n]).length)))
  const line = (cells: string[]) => cells.map((t, i) => t.padEnd(widths[i]!)).join('  ').trimEnd()
  say(result, line(names), line(names.map((n) => '-'.repeat(n.length))), ...rows.map((r) => line(names.map((n) => cell(r[n])))))
}

export function powershell(m: Machine, net: Network, input: string, result: ShellOutput) {
  if (!input.trim()) return
  m.history.push(input.trim())
  // Un texte copié d'une page apporte des guillemets courbes : PowerShell les accepte aussi.
  input = input.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  // « (Get-ADUser -Filter *).Count » : le tube entre parenthèses, puis une seule colonne.
  const [, inner, property] = input.trim().match(/^\((.*)\)\.(\w+)$/) ?? []
  const lines = inner ? `${inner} | ${/^count$/i.test(property!) ? 'Measure-Object | ' : ''}Select-Object -ExpandProperty ${property}` : input
  let cmdlet: string | undefined
  try {
    const tokens = tokenize(lines)
    const statements = [[[]]] as Token[][][]
    for (const t of tokens) {
      if (t.kind === 'end') statements.push([[]])
      else if (t.kind === 'pipe') statements.at(-1)!.push([])
      else statements.at(-1)!.at(-1)!.push(t)
    }
    for (const commands of statements) {
      let rows: Obj[] = []
      let view: View = { as: 'text', columns: [] }
      if (commands.length === 1 && !commands[0]!.length) continue
      for (const [i, [head, ...rest]] of commands.entries()) {
        const name = head?.text ?? fail('Un élément de canal vide n’est pas autorisé')
        cmdlet = resolve(name)
        if (!cmdlet) return unknown(name, rest, result)
        const def = CMDLETS[cmdlet]!
        const c: Call = { m, d: m.win!, net, tokens: rest, input: rows, piped: i > 0, result, p: cmdlet === 'Where-Object' ? {} : bind(cmdlet, def, rest), show: (as, ...columns) => { view = { as, columns: columns.length ? columns : view.columns } } }
        rows = def.run(c) ?? []
      }
      print(rows, view, result)
    }
  } catch (e) {
    result.lines.push({ text: `${cmdlet ?? 'PowerShell'} : ${messageOf(e)}`, tone: 'error' })
    if (e instanceof UsageError && cmdlet) result.lines.push({ text: `Exemple : ${CMDLETS[cmdlet]!.example}`, tone: 'help' })
  }
}

function unknown(name: string, rest: Token[], result: ShellOutput) {
  const lower = name.toLowerCase()
  const close = Object.keys(CMDLETS).filter((k) => near(lower, k.toLowerCase()) || k.toLowerCase().replace('-', '') === lower || (rest[0] && k.toLowerCase() === `${lower}-${rest[0].text.toLowerCase()}`))
  result.lines.push({ text: `${name} : Le terme « ${name} » n’est pas reconnu comme nom de commande.`, tone: 'error' }, { text: Object.hasOwn(ELSEWHERE, lower) ? ELSEWHERE[lower]! : close.length && close.length < 4 ? `Tu voulais dire : ${close.join(' ou ')} ?` : 'Ici, c’est Windows. Tape Get-Command pour voir les commandes.', tone: 'help' })
}

export const psPrompt = (m: Machine) => `PS ${windowsPath(m.cwd)}> `

/** Tab : la commande, un paramètre après un tiret, ou un fichier. */
export function psComplete(m: Machine, input: string): { value: string; options: string[] } {
  const [, start, typed] = input.match(/^([\s\S]*?)([^\s|;]*)$/)!
  const before = start!.split(/[|;]/).at(-1)!.trim().split(/\s+/)
  const def = before[0] ? CMDLETS[resolve(before[0]) ?? ''] : undefined
  const files = () => { try { return list(m, m.user, m.cwd) } catch (e) { messageOf(e); return [] } }
  const pool = !before[0] ? Object.keys(CMDLETS) : typed!.startsWith('-') ? [...(def?.at ?? []), ...(def?.on ?? []), ...(def?.with ?? [])].map((p) => `-${p}`) : /^get-help$|^man$|^help$/i.test(before[0]) ? Object.keys(CMDLETS) : files()
  const found = pool.filter((p) => p.toLowerCase().startsWith(typed!.toLowerCase()))
  if (!found.length || (!typed && !before[0])) return { value: input, options: [] }
  let common = found[0]!
  for (const f of found) while (!f.toLowerCase().startsWith(common.toLowerCase())) common = common.slice(0, -1)
  return { value: start! + common + (found.length > 1 ? '' : ' '), options: found.length > 1 ? found : [] }
}

/** Un SELECT minuscule mais honnête, avec les règles et les messages de SQLite : assez pour qu'une injection marche pour de vrai. */
export class SqlError extends Error {}
export type Value = string | number
export type Row = Record<string, Value>

type Token = { kind: 'word' | 'op' | 'text' | 'number' | 'param'; raw: string; value?: Value }

function tokenize(sql: string, params: Value[]): Token[] {
  const tokens: Token[] = []
  const rule = /\s+|--[^\n]*|('(?:[^']|'')*')|(\d+(?:\.\d+)?)|([a-z_]\w*)|(<>|!=|<=|>=|\|\||[=<>(),;*])|(\?)/iy
  let at = 0
  let used = 0
  while (at < sql.length) {
    rule.lastIndex = at
    const m = rule.exec(sql)
    if (!m) throw new SqlError(`unrecognized token: "${sql[at] === "'" ? sql.slice(at) : sql[at]}"`)
    at = rule.lastIndex
    const [raw, text, number, word, op, param] = m
    if (text) tokens.push({ kind: 'text', raw, value: text.slice(1, -1).replaceAll("''", "'") })
    else if (number) tokens.push({ kind: 'number', raw, value: Number(number) })
    else if (word) tokens.push({ kind: 'word', raw })
    else if (op) tokens.push({ kind: 'op', raw })
    else if (param) tokens.push({ kind: 'param', raw, value: params[used++] ?? '' })
  }
  return tokens
}

const truthy = (v: Value) => (typeof v === 'number' ? v !== 0 : (parseFloat(v) || 0) !== 0)
const like = (text: string, pattern: string) =>
  new RegExp(`^${pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '[^]*').replace(/_/g, '[^]')}$`, 'i').test(text)

/** Lit `SELECT <colonne> FROM <table> WHERE …`, avec AND, OR, NOT, LIKE, parenthèses, UNION SELECT et LIMIT. */
export function select(sql: string, table: string, rows: Row[], params: Value[] = [], /** Reçoit les lignes entières, colonnes comprises. */ full?: string[][]): Value[] {
  const tokens = tokenize(sql, params)
  let at = 0
  const peek = () => tokens[at]
  const is = (raw: string) => peek()?.kind !== 'text' && peek()?.raw.toUpperCase() === raw
  const stop = (): never => {
    throw new SqlError(peek() ? `near "${peek()!.raw}": syntax error` : 'incomplete input')
  }
  const eat = (raw: string) => (is(raw) ? !!++at : false)
  const need = (raw: string) => eat(raw) || stop()
  const word = () => (peek()?.kind === 'word' ? tokens[at++]!.raw : stop())

  type Expr = (row: Row) => Value
  const primary = (): Expr => {
    if (eat('(')) {
      const inner = or()
      need(')')
      return inner
    }
    const token = peek() ?? stop()
    if (token.value !== undefined) {
      at++
      return () => token.value!
    }
    if (is('TRUE') || is('FALSE')) {
      const value = is('TRUE') ? 1 : 0
      at++
      return () => value
    }
    if (['AND', 'OR', 'UNION', 'SELECT', 'FROM', 'WHERE', 'ORDER', 'LIMIT'].some(is)) stop()
    const name = word()
    if (!Object.hasOwn(rows[0] ?? {}, name.toLowerCase())) throw new SqlError(`no such column: ${name}`)
    return (row) => row[name.toLowerCase()]!
  }
  const compare = (): Expr => {
    let left = primary()
    for (;;) {
      const op = ['=', '<>', '!=', '<=', '>=', '<', '>', 'LIKE'].find(is)
      if (!op) return left
      at++
      const [a, b] = [left, primary()]
      left = (row) => {
        const [x, y] = [a(row), b(row)]
        if (op === 'LIKE') return Number(like(String(x), String(y)))
        // Comme SQLite : un nombre passe toujours avant un texte.
        const order = typeof x === typeof y ? (x < y ? -1 : x > y ? 1 : 0) : typeof x === 'number' ? -1 : 1
        return Number({ '=': order === 0, '<>': order !== 0, '!=': order !== 0, '<': order < 0, '>': order > 0, '<=': order <= 0, '>=': order >= 0 }[op]!)
      }
    }
  }
  const not = (): Expr => {
    if (!eat('NOT')) return compare()
    const inner = not()
    return (row) => Number(!truthy(inner(row)))
  }
  const and = (): Expr => {
    let left = not()
    while (eat('AND')) {
      const [a, b] = [left, not()]
      left = (row) => Number(truthy(a(row)) && truthy(b(row)))
    }
    return left
  }
  const or = (): Expr => {
    let left = and()
    while (eat('OR')) {
      const [a, b] = [left, and()]
      left = (row) => Number(truthy(a(row)) || truthy(b(row)))
    }
    return left
  }
  const query = (): Value[] => {
    need('SELECT')
    const columns = Object.keys(rows[0] ?? {})
    let count = false
    const column = (): Expr[] => {
      if (eat('*')) return columns.map((c) => (row) => row[c]!)
      if (is('COUNT') && tokens[at + 1]?.raw === '(') {
        at += 2
        if (!eat('*')) or()
        need(')')
        count = true
        return [() => 0]
      }
      return [or()]
    }
    const wanted = column()
    while (eat(',')) wanted.push(...column())
    let from: Row[] = [{}]
    if (eat('FROM')) {
      const name = word()
      if (name.toLowerCase() !== table) throw new SqlError(`no such table: ${name}`)
      from = rows
    }
    const where = eat('WHERE') ? or() : null
    let found = from.filter((row) => !where || truthy(where(row)))
    if (eat('ORDER')) {
      need('BY')
      const by = or()
      const down = eat('DESC') ? -1 : (eat('ASC'), 1)
      found = found.toSorted((a, b) => { const [x, y] = [by(a), by(b)]; return down * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0) })
    }
    if (count) {
      full?.push([String(found.length)])
      return [found.length]
    }
    if (eat('LIMIT')) found = found.slice(0, Number(primary()({})))
    full?.push(...found.map((row) => wanted.map((w) => String(w(row)))))
    const first = found.map((row) => wanted[0]!(row))
    if (!eat('UNION')) return first
    eat('ALL')
    const before = at
    const more = query()
    // Le SELECT d'à côté doit rendre une seule colonne, comme celui de la page.
    if (tokens.slice(before).some((t, i, all) => t.raw === ',' && !all.slice(0, i).some((o) => o.raw.toUpperCase() === 'FROM'))) throw new SqlError('SELECTs to the left and right of UNION do not have the same number of result columns')
    return [...first, ...more]
  }
  const result = query()
  // Après un point-virgule, le pilote ignore la suite.
  if (peek() && !is(';')) stop()
  return result
}

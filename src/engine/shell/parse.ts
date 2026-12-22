import { fail } from './files'

/** Morceau d'un mot : `plain` accepte variables et *, `double` seulement les variables, `single` rien. */
type Piece = { text: string; kind: 'plain' | 'double' | 'single' }
export type Word = Piece[]
export type Redirect = { op: '>' | '>>' | '<' | '2>' | '2>>'; to: Word }
export type Command = { words: Word[]; redirects: Redirect[]; /** « 2>&1 » : les erreurs suivent la sortie. */ merge?: boolean }
/** `when` : ce qui sépare cette ligne de tubes de la précédente. */
export type Pipeline = { when: ';' | '&&' | '||'; commands: Command[] }

const OPERATOR = /^(?:2>&1|&&|\|\||2>>|2>|>>|[|;><&()`])/

export function parse(input: string): Pipeline[] {
  const line: Pipeline[] = []
  let command: Command = { words: [], redirects: [] }
  let pipeline: Pipeline = { when: ';', commands: [command] }
  let word: Word | null = null
  let redirect: Redirect['op'] | null = null
  const unexpected = (symbol: string) => fail(`bash: erreur de syntaxe près du symbole inattendu « ${symbol} »`)
  const add = (text: string, kind: Piece['kind']) => (word ??= []).push({ text, kind })
  const endWord = () => {
    if (!word) return
    if (redirect) command.redirects.push({ op: redirect, to: word })
    else command.words.push(word)
    word = redirect = null
  }
  const endCommand = (symbol: string) => {
    endWord()
    if (redirect || (!command.words.length && !command.redirects.length)) unexpected(symbol)
  }

  for (let i = 0; i < input.length; ) {
    const c = input[i]!
    if (/\s/.test(c)) {
      endWord()
      i++
    } else if (c === '#' && !word) break
    else if (c === '\\') {
      add(input[i + 1] ?? '', 'single')
      i += 2
    } else if (c === "'" || c === '"') {
      let text = ''
      for (i++; input[i] !== c; i++) {
        if (i >= input.length) fail(`bash: guillemet ${c} ouvert mais jamais fermé`)
        if (c === '"' && input[i] === '\\' && /["\\$`]/.test(input[i + 1] ?? '')) {
          add(text, 'double')
          add(input[++i]!, 'single')
          text = ''
        } else text += input[i]
      }
      add(text, c === '"' ? 'double' : 'single')
      i++
    } else {
      const op = input.slice(i, i + 4).match(OPERATOR)?.[0]
      // « 2> » n'est un opérateur qu'en début de mot : « a2>b » écrit « a2 » dans b.
      if (!op || (op.startsWith('2') && word)) {
        add(c, 'plain')
        i++
        continue
      }
      i += op.length
      if (op === '2>&1') {
        command.merge = true
        continue
      }
      if (op.includes('>') || op === '<') {
        endWord()
        if (redirect) unexpected(op)
        redirect = op as Redirect['op']
      } else if (op === '|' || op === ';' || op === '&&' || op === '||') {
        endCommand(op)
        command = { words: [], redirects: [] }
        if (op === '|') pipeline.commands.push(command)
        else {
          line.push(pipeline)
          pipeline = { when: op, commands: [command] }
        }
      } else unexpected(op)
    }
  }
  endWord()
  const empty = !command.words.length && !command.redirects.length
  if (redirect || (empty && (pipeline.commands.length > 1 || pipeline.when !== ';'))) unexpected('newline')
  if (!empty) line.push(pipeline)
  return line
}

/** Mot après variables et ~. `pattern` protège par « \ » les caractères qui ne sont pas des jokers. */
export function expand(word: Word, variable: (name: string) => string, home: string) {
  // Les lettres simples arrivent une par une : on les recolle pour lire « $HOME » en entier.
  const pieces: Piece[] = []
  for (const p of word) {
    const last = pieces.at(-1)
    if (last && last.kind === p.kind) last.text += p.text
    else pieces.push({ ...p })
  }
  let text = ''
  let pattern = ''
  let wild = false
  pieces.forEach(({ text: raw, kind }, i) => {
    let value = raw
    if (i === 0 && kind === 'plain' && (/^~\//.test(value) || (value === '~' && pieces.length === 1))) value = home + value.slice(1)
    if (kind !== 'single') value = value.replace(/\$(?:\{(\w+)\}|(\w+|\?))/g, (_, a?: string, b?: string) => variable(a ?? b!))
    text += value
    if (kind === 'plain' && /[*?]/.test(value)) wild = true
    pattern += value.replace(kind === 'plain' ? /\\/g : /[\\*?]/g, '\\$&')
  })
  return { text, pattern, wild }
}

/** Compare un nom à un motif avec * et ?. Écrit sans RegExp : un motif piégé ne peut pas figer la page. */
export function glob(pattern: string, name: string) {
  const parts = pattern.match(/\\[\s\S]|[\s\S]/g) ?? []
  let p = 0
  let n = 0
  let star = -1
  let retry = 0
  while (n < name.length) {
    const part = parts[p]
    if (part === '*') {
      star = p++
      retry = n
    } else if (part !== undefined && (part === '?' || part.at(-1) === name[n])) {
      p++
      n++
    } else if (star >= 0) {
      p = star + 1
      n = ++retry
    } else return false
  }
  while (parts[p] === '*') p++
  return p === parts.length
}

type Atom = { test: (c: string) => boolean; optional: boolean; many: boolean }

/** Motif de grep : . [abc] * ^ $ et, avec -E, + ? |. Sans RegExp, pour la même raison que `glob`. */
export function matcher(pattern: string, { extended = false, ignoreCase = false } = {}): (text: string) => boolean {
  const fold = (s: string) => (ignoreCase ? s.toLowerCase() : s)
  const branches = [{ atoms: [] as Atom[], start: false, end: false }]
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!
    const branch = branches.at(-1)!
    const { atoms } = branch
    const add = (test: Atom['test']) => atoms.push({ test, optional: false, many: false })
    const literal = (l: string) => add((x) => x === fold(l))
    const last = atoms.at(-1)
    const escaped = c === '\\' ? pattern[i + 1] : undefined
    if (c === '|' && extended || escaped === '|' && !extended) {
      branches.push({ atoms: [], start: false, end: false })
      if (escaped) i++
    } else if (escaped !== undefined) {
      literal(escaped)
      i++
    } else if (c === '^' && !atoms.length) branch.start = true
    else if (c === '$' && (i === pattern.length - 1 || pattern[i + 1] === '|' && extended)) branch.end = true
    else if (c === '.') add(() => true)
    else if (last && (c === '*' || (extended && (c === '+' || c === '?')))) {
      last.optional ||= c !== '+'
      last.many ||= c !== '?'
    } else if (extended && (c === '(' || c === '{')) return fail(`« ${c} » n’est pas géré ici`)
    else if (c === '[') {
      const [whole, not, set] = pattern.slice(i).match(/^\[(\^?)(\]?[^\]]*)\]/) ?? fail('[ sans ] correspondant')
      const ranges = [...set!.matchAll(/([\s\S])-([\s\S])|[\s\S]/g)].map((r) => [r[1] ?? r[0], r[2] ?? r[0]] as const)
      const has = (x: string) => ranges.some(([a, b]) => x >= a && x <= b)
      add((x) => (has(x) || (ignoreCase && has(x.toUpperCase()))) !== (not === '^'))
      i += whole!.length - 1
    } else literal(c)
  }

  return (raw) => {
    const text = fold(raw)
    return branches.some(({ atoms, start, end }) => {
      // Toutes les positions possibles avancent ensemble : le temps reste proportionnel au texte.
      let states = new Set<number>()
      const enter = (set: Set<number>, at: number) => {
        for (let a = at; !set.has(a); a++) {
          set.add(a)
          if (!atoms[a]?.optional) break
        }
      }
      enter(states, 0)
      for (const c of text) {
        if (!end && states.has(atoms.length)) return true
        const next = new Set<number>()
        for (const s of states) {
          const atom = atoms[s]
          if (!atom?.test(c)) continue
          enter(next, s + 1)
          if (atom.many) next.add(s)
        }
        if (!start) enter(next, 0)
        states = next
      }
      return states.has(atoms.length)
    })
  }
}

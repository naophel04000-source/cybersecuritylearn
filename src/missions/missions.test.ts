import { describe, expect, it } from 'vitest'
import { isDone, reward, start, submit, takeHint } from '../engine/mission'
import { isIp } from '../engine/network'
import { request } from '../engine/http'
import { shell } from '../engine/shell'
import { MANUAL } from '../engine/shell/manual'
import { CMDLETS } from '../engine/shell/powershell'
import type { Cli } from '../engine/shell/cisco'
import { GLOSSARY } from '../glossary'
import type { Machine } from '../engine/machine'
import type { Mission, Step, World } from '../engine/mission'
import { MISSIONS } from '.'
import { escape } from '../sites/escape'
import { boot, frame } from './demo'
import { THREATS } from './defenses'
import { grade } from '../ui/Levels'
import { enqueteMail, PROOFS } from './enquete-mail'
import { draw, finish, TASKS } from './quotidien'

const rich = (s: Step) => [s.say, s.goal, ...s.hints].join(' ')
/** Copie des disques : essayer une commande conseillée ne doit pas faire avancer la vraie partie. */
const copy = (hosts: Record<string, Machine>): Record<string, Machine> => JSON.parse(JSON.stringify(hosts), (k, v) => (k === 'entries' && v ? Object.assign(Object.create(null), v) : v))

/** Joue une mission comme un joueur parfait : commandes tapées pour de vrai, disques gardés d'une étape à l'autre. */
type Trial = { hosts: Record<string, Machine>; device: string; /** Où en est la connexion au switch. */ cli?: Cli }
const trial = (hosts: Record<string, Machine>, machine: Machine): Trial => ({ hosts: copy(hosts), device: shell.current(machine).device, cli: structuredClone(shell.current(machine).cli) })
function play(m: Mission, seed: number, look?: (step: Step, w: World, trials: Trial[], failed: boolean) => void) {
  let p = start(seed)
  const hosts: Record<string, Machine> = {}
  for (const step of m.steps) {
    const w = m.build(seed, p.step)
    boot(m, w, hosts)
    if (m.server) w.net.server = hosts.serveur
    const ips = w.net.devices.flatMap((d) => d.nics.map((n) => n.ip))
    expect(new Set(ips).size).toBe(ips.length)
    expect(ips.every(isIp)).toBe(true)
    const machine = hosts[step.seat ?? 'poste']!
    let answer = step.solution?.(w)
    if (step.solve) {
      const seen: string[] = []
      const at = p.step
      let error: string | null = null
      const trials = look ? [trial(hosts, machine)] : []
      let failed = false
      for (const move of step.solve(w)) {
        expect(p.step, `${step.goal} : réussi avant la fin de la solution`).toBe(at)
        const secret = shell.secret(machine)
        let lines: string[] = []
        if (typeof move === 'string') {
          const out = shell.execute(machine, w.net, move)
          failed ||= out.lines.some((l) => l.tone === 'error')
          lines = out.lines.map((l) => l.text)
          seen.push(...lines)
          if (look && !shell.secret(machine)) trials.push(trial(hosts, machine))
        } else expect(shell.writeFile(machine, move.path, move.edit(shell.readFile(machine, move.path) ?? '')), move.path).toBeNull()
        if (step.expects !== 'run') continue
        const result = submit(m, p, w, { kind: 'run', cmd: typeof move === 'string' && !secret ? move : '', lines, machine: shell.current(machine) })
        p = result.progress
        error = result.error
      }
      if (step.expects === 'run') expect(p.step, `${step.goal} → ${error} ${seen.slice(-3).join(' / ')}`).toBe(at + 1)
      // La réponse à taper doit être visible à l'écran.
      // Sauf un petit nombre : le joueur compte des lignes.
      if (answer?.kind === 'text' && !/^\d$/.test(answer.value)) expect(seen.join('\n').toLowerCase(), step.goal).toContain(answer.value.toLowerCase())
      // « Lequel revient le plus ? » : un seul premier, jamais d'égalité.
      if (answer?.kind === 'text' && /\b(le|la) plus\b/.test(step.goal)) {
        const ranks = seen.flatMap((l) => { const [, n, what] = /^\s*(\d[\d,]*[KMG]?)\s+(\S.*)$/.exec(l) ?? []; return n ? [{ n: parseFloat(n.replace(',', '.')) * ({ K: 1, M: 1e3, G: 1e6 }[n.at(-1)!] ?? 1), what: what! }] : [] })
        const first = ranks.filter((r) => r.n === Math.max(...ranks.map((x) => x.n)))
        expect(ranks.length, step.goal).toBeGreaterThan(1)
        if (!/^\d+$/.test(answer.value)) expect(first.map((r) => r.what.toLowerCase()), step.goal).toEqual([expect.stringContaining(answer.value.toLowerCase())])
      }
      look?.(step, w, trials, failed)
    } else look?.(step, w, [trial(hosts, machine)], false)
    if (step.expects === 'run') continue
    answer = step.solution!(w)
    expect(answer.kind).toBe(step.expects)
    if (answer.kind === 'choice') expect(step.options).toContain(answer.value)
    if (answer.kind === 'select') for (const id of answer.devices) expect(step.choices).toContain(id)
    if (answer.kind === 'look') expect(step.visit).toBe(answer.device)
    // Le vrai terminal doit donner exactement le résultat que la mission attend.
    if (seed < 20 && (answer.kind === 'ping' || answer.kind === 'port')) {
      const cmd = answer.kind === 'ping' ? `ping ${answer.to}` : `nc -zv ${answer.to} ${answer.port}`
      expect(shell.execute(shell.create(w.net, w.self), w.net, cmd)[answer.kind]).toMatchObject({ to: answer.to, ok: answer.ok })
    }
    const result = submit(m, p, w, answer)
    expect(result.error, step.goal).toBeNull()
    p = result.progress
  }
  expect(isDone(m, p)).toBe(true)
  expect(reward(m, p)).toBe(m.xp)
}

describe.each([...MISSIONS, ...TASKS])('mission $id, $title', (m) => {
  it('se termine avec ses propres solutions, quelles que soient les adresses', () => {
    for (let seed = 0; seed < (m.steps.some((s) => s.solve) ? 25 : 300); seed++) play(m, seed)
  })
  it('refuse les autres réponses avec une explication', () => {
    m.steps.forEach((s, i) => {
      const w = m.build(7, i)
      boot(m, w)
      const right = s.expects === 'run' ? undefined : s.solution!(w)
      if (right?.kind === 'text') expect(s.check({ kind: 'text', value: 'zzz' }, w)).toBeTruthy()
      if (right?.kind !== 'choice') return
      for (const value of s.options!.filter((o) => o !== right.value)) expect(s.check({ kind: 'choice', value }, w)).toBeTruthy()
    })
  })
  it('reste brève : 20 mots au plus par texte', () => {
    for (const s of m.steps) for (const t of [s.say, s.goal, ...s.hints]) expect(t.split(/\s+/).length, t).toBeLessThanOrEqual(20)
    expect(m.recap.length).toBeLessThanOrEqual(3)
  })
  it('ne conseille que des commandes qui marchent', () => {
    play(m, 7, (s, w, trials, failed) => {
      if (failed) return // L'étape montre justement une erreur.
      for (const [, cmd] of rich(s).matchAll(/`((?:sudo |[a-z][\w-]* |[A-Z][a-z]+-[A-Z]\w+ )[^`<…]+)`/g)) {
        // « grep -r » seul est un morceau de commande ; dans un défi, le premier essai doit échouer.
        if (/^\w+ -\w+$|^sort \|/.test(cmd!) || (m.boss && s.goal.includes(cmd!))) continue
        // Sur une copie neuve à chaque fois, avant la solution ou après (« cd » d'abord, puis la commande).
        const errors = trials.map(({ hosts, device, cli }) => {
          const fresh = copy(hosts)
          if (cli) fresh[device]!.cli = structuredClone(cli)
          return shell.execute(fresh[device]!, { ...w.net, hosts: fresh }, cmd!).lines.filter((l) => l.tone === 'error')
        })
        expect(errors.find((e) => !e.length) ?? errors[0], cmd).toEqual([])
      }
    })
  })
  it('définit chaque terme cliquable', () => {
    for (const s of m.steps) for (const [, term] of rich(s).replace(/`[^`]*`/g, '').matchAll(/\[([^\]]+)\]/g)) expect(GLOSSARY[term!], term).toBeTruthy()
  })
})

it('l’enquête : chaque preuve existe, se trouve en fouillant, et une erreur coûte des XP', () => {
  const step = enqueteMail.steps[0]!
  const w = enqueteMail.build(7, 0)
  const keys = Object.values(PROOFS).flatMap((p) => p.from)
  for (const key of keys.filter((k) => !k.startsWith('$'))) expect(request(w.net, 'poste', key).status, key).toBe(200)
  expect(shell.execute(shell.create(w.net, 'poste'), w.net, 'whois quai9-port.example').lines[1]!.text).toContain('2 jours')
  // Le détail de la photo n'est dans aucun texte ; les autres pages le montrent bien.
  for (const [id, text] of [['nom', 'Oda Merrin'], ['absence', 'le 14'], ['logiciel', 'Amarre 3']] as const) expect(request(w.net, 'poste', PROOFS[id]!.from[0]!).html).toContain(text)
  const right = step.solution!(w)
  if (right.kind !== 'case') throw new Error()
  const wrong = submit(enqueteMail, start(7), w, { kind: 'case', links: { ...right.links, nom: right.links.porte! } })
  expect(wrong.error).toContain('Oda Merrin')
  expect(wrong.progress).toMatchObject({ step: 0, spent: 10 })
})

it('chaque niveau a son nom, et aucun texte ne se répète', () => {
  expect(new Set(MISSIONS.map((m) => m.id)).size).toBe(MISSIONS.length)
  expect(new Set(MISSIONS.map((m) => m.title)).size).toBe(MISSIONS.length)
})

it('fait payer les indices, avec un minimum garanti', () => {
  const m = MISSIONS[0]!
  let p = takeHint(start(7))
  expect(reward(m, p)).toBe(95)
  for (let i = 0; i < 5; i++) p = takeHint(p)
  expect(p.hints).toBe(3)
  expect(reward(m, { ...p, spent: 999 })).toBe(40)
})

it('garde l’étape et explique après une erreur', () => {
  const m = MISSIONS[0]!
  const r = submit(m, start(7), m.build(7, 0), { kind: 'label', device: 'poste', value: '127.0.0.1' })
  expect(r.progress.step).toBe(0)
  expect(r.error).toContain('eth0')
})

it('ne reste jamais muet quand le joueur prend de l’avance', () => {
  for (const m of MISSIONS) m.steps.forEach((step, i) => {
    // « ssh » et « cle-ssh » : prendre de l'avance, c'est déjà être connecté. L'étape est alors réussie en chemin.
    if (!step.solve || step.expects !== 'run' || ['ssh', 'cle-ssh'].includes(m.id)) return
    for (let j = i + 1; j < m.steps.length; j++) {
      if (!m.steps[j]!.solve) continue
      const hosts: Record<string, Machine> = {}
      let answer: string | null = ''
      for (const k of [...Array(i).keys(), j, i]) {
        const { solve, seat = 'poste' } = m.steps[k]!
        const w = m.build(7, i)
        boot(m, w, hosts)
        if (m.server) w.net.server = hosts.serveur
        for (const move of solve?.(w) ?? []) {
          const out = typeof move === 'string' ? shell.execute(hosts[seat]!, w.net, move).lines : []
          const lines = out.map((l) => l.text)
          if (typeof move !== 'string') shell.writeFile(hosts[seat]!, move.path, move.edit(shell.readFile(hosts[seat]!, move.path) ?? ''))
          if (answer !== null || k !== i) answer = step.check({ kind: 'run', cmd: typeof move === 'string' ? move : '', lines, machine: shell.current(hosts[seat]!) }, w)
          // Le terminal a refusé la commande et dit pourquoi : ce n'est pas du silence.
          if (answer === '' && out.some((l) => l.tone === 'help')) answer = out.at(-1)!.text
        }
      }
      // Réussi, ou une phrase qui dit quoi faire. Jamais le silence.
      expect(answer, `${m.id} : étape ${j + 1} faite avant la ${i + 1}`).not.toBe('')
    }
  })
})

describe.each(MISSIONS.flatMap(({ id, demos }) => (demos ?? []).map((demo) => ({ id, demo, step: demo.step }))))('démonstration $id, étape $step', ({ id, demo, step }) => {
  const count = demo.beats(demo.build()).length
  const frames = Array.from({ length: count }, (_, i) => frame(demo, i))
  it('prépare une étape qui existe, en peu de mots', () => {
    expect(MISSIONS.find((m) => m.id === id)?.steps[step]).toBeTruthy()
    expect(count).toBeLessThanOrEqual(9)
    for (const { beat } of frames) {
      expect(beat.say.split(/\s+/).length, beat.say).toBeLessThanOrEqual(20)
      for (const [, term] of beat.say.matchAll(/\[([^\]]+)\]/g)) expect(GLOSSARY[term!], term).toBeTruthy()
    }
  })
  it('ne montre que des gestes qui marchent, et surligne ce qui est à l’écran', () => {
    for (const { beat, after, page } of frames) {
      if (!frames.some((f) => f.beat.fails)) expect(after.filter((l) => l.tone === 'error'), beat.cmd).toEqual([])
      if (beat.visit) expect(page!.res.status, beat.say).toBe(200)
      const text = beat.visit ? page!.res.html : after.filter((l) => !l.prompt).map((l) => l.text).join('\n')
      if (beat.mark) expect(text.includes(beat.mark) || text.includes(escape(beat.mark)), beat.mark).toBe(true)
    }
  })
})

it('chaque mission commence par une démonstration', () => {
  for (const m of MISSIONS) expect(m.demos?.[0]?.step, m.id).toBe(0)
})

it('n’attend jamais une commande que personne n’a encore montrée', () => {
  const CISCO = ['enable', 'configure', 'vlan', 'name', 'interface', 'switchport', 'shutdown', 'description', 'show', 'write', 'permit', 'deny']
  /** Le premier mot de chaque morceau, sans « sudo » ni son option. */
  const words = (text: string) => text.split(/[|;]|&&/).map((c) => c.trim().replace(/^sudo (-u \S+ )?|^do /, '').split(/\s/)[0]!).filter((c) => c in MANUAL || c in CMDLETS || CISCO.includes(c))
  const seen = new Set<string>()
  for (const m of MISSIONS) {
    for (const d of m.demos ?? []) for (const b of d.beats(d.build())) words(b.cmd ?? '').forEach((c) => seen.add(c))
    m.steps.forEach((s, i) => {
      for (const [, cmd] of `${s.say} ${s.goal}`.matchAll(/`([^`]+)`/g)) words(cmd!).forEach((c) => seen.add(c))
      if (!s.solve) return
      const w = m.build(7, i)
      boot(m, w)
      for (const move of s.solve(w)) if (typeof move === 'string') for (const c of words(move)) expect(seen, `${m.id}, étape ${i + 1}`).toContain(c)
    })
  }
})

describe('tâches du jour', () => {
  const all = Object.fromEntries(MISSIONS.map((m) => [m.id, m.xp]))
  it('ne redemande que ce qui a été appris, trois par jour, sans doublon', () => {
    expect(draw(undefined, {}, '2026-12-24').picks).toEqual([])
    expect(draw(undefined, { terminal: 80 }, '2026-12-24').picks).toEqual(['jour/terminal/3'])
    const d = draw(undefined, all, '2026-12-24')
    expect(new Set(d.picks.map((id) => id.split('/')[1])).size).toBe(3)
    expect(draw(d, { ...all, terminal: 1 }, '2026-12-24').picks).toEqual(d.picks)
    expect(draw(draw(undefined, {}, '2026-12-24'), all, '2026-12-24').picks).toEqual([])
  })
  it('paie une seule fois, et fait passer toutes les tâches avant d’en répéter une', () => {
    let d = draw(undefined, all, '2026-01-01')
    const seen = new Set<string>()
    for (let i = 1; seen.size < TASKS.length; i++) {
      expect(i).toBeLessThan(20)
      d = draw(d, all, `2026-01-${String(i).padStart(2, '0')}`)
      expect(d.done).toEqual([])
      for (const id of d.picks) { d = finish(finish(d, id, 25), id, 25); seen.add(id) }
    }
    const before = d.xp
    expect(finish(d, d.done[0]!, 25).xp).toBe(before)
  })
  it('ne donne pas la commande dans la consigne', () => {
    for (const t of TASKS) for (const [, code] of `${t.steps[0]!.say} ${t.steps[0]!.goal}`.matchAll(/`([^`]+)`/g)) expect(code!.split(' ')[0]! in MANUAL, `${t.id} : ${code}`).toBe(false)
  })
})

it('sans faute ou presque, on atteint le dernier grade', () => {
  const best = (part: number) => Object.fromEntries(MISSIONS.map((m) => [m.id, m.xp * part]))
  expect(grade(MISSIONS, best(0.85)).next).toBeUndefined()
  expect(grade(MISSIONS, best(0.7)).next).toBeDefined()
})
it('chaque barrière du tableau de bord mène à un niveau qui existe', () => {
  const walls = THREATS.flatMap((t) => t.walls.map(([, id]) => id))
  for (const id of walls) expect(MISSIONS.some((m) => m.id === id), id).toBe(true)
  expect(new Set(walls).size).toBe(walls.length)
})

it('dit qu’un fichier à retrouver a été supprimé, au lieu de laisser chercher en vain', () => {
  const after = (id: string, who: string, step: number, ...cmds: string[]) => {
    const m = MISSIONS.find((x) => x.id === id)!
    const w = m.build(7, step)
    const machine = boot(m, w)[`pc-${who}`]!
    let error: string | null = null
    for (const cmd of cmds) error = submit(m, { ...start(7), step }, w, { kind: 'run', cmd, lines: shell.execute(machine, w.net, cmd).lines.map((l) => l.text), machine }).error ?? null
    return error
  }
  expect(after('matinee', 'accueil', 0, 'rm -r Téléchargements')).toMatch(/Recommence le niveau/)
  expect(after('matinee', 'accueil', 0, 'mv Téléchargements/divers/commande-mardi.csv Images/mardi.csv', 'ls')).toBeNull()
  const step = MISSIONS.find((m) => m.id === 'fichier-disparu')!.steps.findIndex((s) => s.goal.includes('`mv`'))
  expect(after('fichier-disparu', 'timo', step, 'rm -r Images/bateaux')).toMatch(/Recommence le niveau/)
})

import { describe, expect, it } from 'vitest'
import { isDone, reward, start, submit, takeHint } from '../engine/mission'
import { isIp } from '../engine/network'
import { request } from '../engine/http'
import { shell } from '../engine/shell'
import { GLOSSARY } from '../glossary'
import { MISSIONS } from '.'
import { escape } from '../sites/escape'
import { frame } from './demo'
import { DEMOS } from './demos'
import { enqueteMail, PROOFS } from './enquete-mail'

describe.each(MISSIONS)('mission $title', (m) => {
  it('se termine avec ses propres solutions, quelles que soient les adresses', () => {
    for (let seed = 0; seed < 300; seed++) {
      let p = start(seed)
      for (const step of m.steps) {
        const w = m.build(seed, p.step)
        const ips = w.net.devices.flatMap((d) => d.nics.map((n) => n.ip))
        expect(new Set(ips).size).toBe(ips.length)
        expect(ips.every(isIp)).toBe(true)
        const answer = step.solution(w)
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
        expect(result.error).toBeNull()
        p = result.progress
      }
      expect(isDone(m, p)).toBe(true)
      expect(reward(m, p)).toBe(m.xp)
    }
  })
  it('refuse les autres choix avec une explication', () => {
    m.steps.forEach((s, i) => {
      const w = m.build(7, i)
      const right = s.solution(w)
      if (right.kind !== 'choice') return
      for (const value of s.options!.filter((o) => o !== right.value)) expect(s.check({ kind: 'choice', value }, w)).toBeTruthy()
    })
  })
  it('reste brève : 20 mots au plus par texte', () => {
    for (const s of m.steps) for (const t of [s.say, s.goal, ...s.hints]) expect(t.split(/\s+/).length, t).toBeLessThanOrEqual(20)
    expect(m.recap.length).toBeLessThanOrEqual(3)
  })
  it('ne conseille que des commandes qui marchent', () => {
    m.steps.forEach((s, i) => {
      const w = m.build(7, i)
      for (const [, cmd] of [s.say, s.goal, ...s.hints].join(' ').matchAll(/`((?:ls|cat|rm|grep|ip|whois|curl|nmap) [^`<]+)`/g)) {
        const out = shell.execute(shell.create(w.net, s.seat ?? 'poste'), w.net, cmd!)
        expect(out.lines.filter((l) => l.tone === 'error'), cmd).toEqual([])
      }
    })
  })
  it('définit chaque terme cliquable', () => {
    for (const s of m.steps) for (const [, term] of (s.say + s.goal).matchAll(/\[([^\]]+)\]/g)) expect(GLOSSARY[term!], term).toBeTruthy()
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
  const right = step.solution(w)
  if (right.kind !== 'case') throw new Error()
  const wrong = submit(enqueteMail, start(7), w, { kind: 'case', links: { ...right.links, nom: right.links.porte! } })
  expect(wrong.error).toContain('Oda Merrin')
  expect(wrong.progress).toMatchObject({ step: 0, spent: 10 })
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

describe.each(Object.entries(DEMOS).flatMap(([id, all]) => all.map((demo) => ({ id, demo, step: demo.step }))))('démonstration $id, étape $step', ({ id, demo, step }) => {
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
      expect(after.filter((l) => l.tone === 'error'), beat.cmd).toEqual([])
      if (beat.visit) expect(page!.res.status, beat.say).toBe(200)
      const text = beat.visit ? page!.res.html : after.filter((l) => !l.prompt).map((l) => l.text).join('\n')
      if (beat.mark) expect(text.includes(beat.mark) || text.includes(escape(beat.mark)), beat.mark).toBe(true)
    }
  })
})

it('chaque mission commence par une démonstration', () => {
  for (const m of MISSIONS) expect(DEMOS[m.id]?.[0]?.step, m.id).toBe(0)
})

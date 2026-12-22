import { describe, expect, it } from 'vitest'
import { isDone, reward, start, submit, takeHint } from '../engine/mission'
import { isIp } from '../engine/network'
import { shell } from '../engine/shell'
import { GLOSSARY } from '../glossary'
import { MISSIONS } from '.'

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
  it('définit chaque terme cliquable', () => {
    for (const s of m.steps) for (const [, term] of (s.say + s.goal).matchAll(/\[([^\]]+)\]/g)) expect(GLOSSARY[term!], term).toBeTruthy()
  })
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

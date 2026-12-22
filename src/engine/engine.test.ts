import { describe, expect, it } from 'vitest'
import { GLOSSARY } from '../glossary'
import { premierJour as m, SELF } from '../missions/premier-jour'
import { isDone, reward, start, submit, takeHint } from './mission'
import { broadcastOf, deviceById, isIp, networkOf, route, sameNetwork } from './network'
import { run } from './terminal'

const world = m.build(7)
const ip = (id: string) => deviceById(world.net, id).nics[0]!.ip
const text = (cmd: string) => run(world.net, SELF, cmd).lines.map((l) => l.text).join('\n')

describe('adresses', () => {
  it('calcule réseau et diffusion, même au-delà de 128', () => {
    expect(networkOf('192.168.10.77', 24)).toBe('192.168.10.0')
    expect(broadcastOf('192.168.10.77', 26)).toBe('192.168.10.127')
    expect(sameNetwork('192.168.10.1', '192.168.11.1', 24)).toBe(false)
    expect(sameNetwork('192.168.10.1', '192.168.11.1', 23)).toBe(true)
  })
  it('refuse les adresses impossibles', () => {
    expect(isIp('192.168.1.256')).toBe(false)
    expect(isIp('192.168.1')).toBe(false)
  })
})

describe('acheminement', () => {
  it('reste sur le switch entre voisins', () => {
    expect(route(world.net, SELF, ip('imprimante'))).toEqual({ ok: true, path: ['poste', 'switch', 'imprimante'], routers: 0 })
  })
  it('passe par le router vers un autre réseau', () => {
    expect(route(world.net, SELF, ip('camera'))).toEqual({ ok: true, path: ['poste', 'switch', 'router', 'camera'], routers: 1 })
  })
  it('échoue sans boucler sur une adresse inexistante', () => {
    expect(route(world.net, SELF, '10.9.8.7').ok).toBe(false)
    expect(route(world.net, SELF, ip(SELF).replace(/\d+$/, '200')).ok).toBe(false)
  })
})

describe('terminal', () => {
  it('accepte les abréviations usuelles', () => {
    for (const cmd of ['ip a', 'ip addr', 'ip address show', 'sudo ip a']) expect(text(cmd)).toContain(`inet ${ip(SELF)}/24`)
    for (const cmd of ['ip r', 'ip route']) expect(text(cmd)).toContain(`default via ${ip('router')}`)
  })
  it('oriente depuis une commande Windows', () => expect(text('ipconfig')).toContain('ip a'))
  it('affiche un ttl réduit après un router', () => expect(text(`ping ${ip('camera')}`)).toContain('ttl=63'))
})

describe('mission Premier jour', () => {
  it('se termine avec ses propres solutions, quelles que soient les adresses', () => {
    for (let seed = 0; seed < 500; seed++) {
      const w = m.build(seed)
      const ips = w.net.devices.flatMap((d) => d.nics.map((n) => n.ip))
      expect(new Set(ips).size).toBe(ips.length)
      expect(ips.every(isIp)).toBe(true)
      let p = start(seed)
      for (const step of m.steps) p = submit(m, p, w, step.solution(w)).progress
      expect(isDone(m, p)).toBe(true)
      expect(reward(m, p)).toBe(100)
    }
  })
  it('garde l’étape et explique après une erreur', () => {
    const r = submit(m, start(7), world, { kind: 'label', device: 'poste', value: '127.0.0.1' })
    expect(r.progress.step).toBe(0)
    expect(r.error).toContain('eth0')
  })
  it('fait payer les indices, avec un minimum garanti', () => {
    let p = start(7)
    p = takeHint(p)
    expect(reward(m, p)).toBe(95)
    for (let i = 0; i < 5; i++) p = takeHint(p)
    expect(p.hints).toBe(3)
    expect(reward(m, { ...p, spent: 999 })).toBe(40)
  })
  it('définit chaque terme cliquable', () => {
    for (const s of m.steps) for (const [, term] of (s.say + s.goal).matchAll(/\[([^\]]+)\]/g)) expect(GLOSSARY[term!]).toBeTruthy()
  })
  it('reste brève : 20 mots au plus par texte', () => {
    for (const s of m.steps) for (const t of [s.say, s.goal, ...s.hints]) expect(t.split(/\s+/).length).toBeLessThanOrEqual(20)
  })
})

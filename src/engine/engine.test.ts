import { describe, expect, it } from 'vitest'
import { office, SELF } from '../missions/office'
import { broadcastOf, deviceById, isIp, neighbours, networkOf, route, sameNetwork } from './network'
import { run } from './terminal'

const world = office(7)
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

describe('table ARP', () => {
  const net = structuredClone(world.net)
  const self = deviceById(net, SELF)
  const mac = (id: string) => deviceById(net, id).nics[0]!.mac
  it('apprend le voisin, ou la passerelle pour un autre réseau', () => {
    expect(neighbours(net, SELF, [ip('camera')])).toEqual([{ ip: ip('router'), mac: mac('router') }])
    expect(neighbours(net, SELF, [ip('router').replace(/\d+$/, '200')])[0]!.mac).toBeNull()
  })
  it('détourne le trafic si la passerelle est usurpée', () => {
    self.arp = [{ ip: ip('router'), mac: mac('serveur') }]
    expect(route(net, SELF, ip('camera')).path).toEqual(['poste', 'switch', 'serveur', 'switch', 'router', 'camera'])
  })
})

describe('terminal', () => {
  it('accepte les abréviations usuelles', () => {
    for (const cmd of ['ip a', 'ip addr', 'ip address show', 'sudo ip a']) expect(text(cmd)).toContain(`inet ${ip(SELF)}/24`)
    for (const cmd of ['ip r', 'ip route']) expect(text(cmd)).toContain(`default via ${ip('router')}`)
  })
  it('oriente depuis une commande Windows', () => expect(text('ipconfig')).toContain('ip a'))
  it('affiche un ttl réduit après un router', () => expect(text(`ping ${ip('camera')}`)).toContain('ttl=63'))
  it('teste un port', () => {
    const net = structuredClone(world.net)
    deviceById(net, 'serveur').ports = [993]
    expect(run(net, SELF, `nc -zv ${ip('serveur')} 993`).port?.ok).toBe(true)
    expect(run(net, SELF, `nc -zv ${ip('serveur')} 110`).lines[0]!.text).toContain('refused')
  })
})

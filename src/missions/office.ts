import { deviceById, isIp } from '../engine/network'
import type { Answer, World } from '../engine/mission'

/** Générateur à graine : même partie après un rechargement, adresses neuves quand on rejoue. */
export function random(seed: number) {
  let s = seed >>> 0
  return (min: number, max: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return min + (Math.floor(s / 65536) % (max - min + 1))
  }
}

export const SELF = 'poste'
export const ipOf = (w: World, id: string) => deviceById(w.net, id).nics[0]!.ip
export const macOf = (w: World, id: string) => deviceById(w.net, id).nics[0]!.mac

/** Le réseau normal de l'entreprise. Une mission le copie puis y introduit sa panne. */
export function office(seed: number): World {
  const pick = random(seed)
  const lan = pick(10, 99)
  const cams = lan + pick(1, 50)
  const mac = () => ['02', ...Array.from({ length: 5 }, () => pick(0, 255).toString(16).padStart(2, '0'))].join(':')
  const nic = (ip: string, on: string, dev = 'eth0') => ({ dev, ip, prefix: 24, mac: mac(), lan: on })
  const server = `192.168.${lan}.${pick(5, 15)}`
  const gateway = `192.168.${lan}.${pick(0, 1) ? 1 : 254}`
  return {
    self: SELF,
    net: {
      lans: { bureau: 'switch', cameras: null, internet: null },
      dns: {
        'intranet.quai9.lan': server,
        'router.quai9.lan': gateway,
        'serveur.quai9.lan': server,
        'phare.example': '203.0.113.10',
        'meteo.example': '203.0.113.20',
        'wiki.example': '203.0.113.30',
        'monip.example': '203.0.113.20',
        'bulletin.example': '203.0.113.30',
        'quai9.example': '203.0.113.10',
        'ancre.example': '203.0.113.20',
        'emploi.example': '203.0.113.30',
      },
      whois: {
        'quai9.example': { age: 6210, owner: 'Quai 9 Manutention' },
        'quai9-port.example': { age: 2, owner: 'masqué' },
        'ancre.example': { age: 3105, owner: 'Ancre Réseau' },
        'emploi.example': { age: 4420, owner: 'Emplois du port' },
        'phare.example': { age: 5230, owner: 'Phare Recherche' },
        'meteo.example': { age: 2980, owner: 'Météo du port' },
        'wiki.example': { age: 3870, owner: 'Wiki du port' },
      },
      devices: [
        { id: 'poste', name: 'Ton poste', gateway, nics: [nic(`192.168.${lan}.${pick(20, 99)}`, 'bureau')] },
        { id: 'imprimante', name: 'Imprimante', gateway, nics: [nic(`192.168.${lan}.${pick(100, 149)}`, 'bureau')] },
        { id: 'serveur', name: 'Serveur', gateway, ports: [22, 80], nics: [nic(server, 'bureau')] },
        { id: 'camera', name: 'Caméra', gateway: `192.168.${cams}.1`, nics: [nic(`192.168.${cams}.${pick(20, 99)}`, 'cameras')] },
        {
          id: 'router', name: 'Router', gateway: '203.0.113.1', ports: [80],
          nics: [nic(gateway, 'bureau'), nic(`192.168.${cams}.1`, 'cameras', 'eth1'), nic('203.0.113.2', 'internet', 'eth2')],
        },
        { id: 'phare', name: 'Internet', gateway: '203.0.113.2', ports: [80, 443], nics: [nic('203.0.113.1', 'internet'), nic('203.0.113.10', 'internet', 'eth1'), nic('203.0.113.20', 'internet', 'eth2'), nic('203.0.113.30', 'internet', 'eth3')] },
      ],
    },
  }
}

/** Adresse attendue sur le plan ; le « /24 » recopié est accepté. */
export function checkAddress(answer: Answer, world: World, id: string, wrong: (value: string) => string) {
  if (answer.kind !== 'label') return null
  const value = answer.value.trim().replace(/\/24$/, '')
  if (value === ipOf(world, id)) return null
  if (!isIp(value)) return 'Une adresse IP, c’est quatre nombres séparés par des points.'
  return wrong(value)
}

/** Une option juste, une explication pour chacune des autres. */
export const checkChoice = (right: string, wrong: Record<string, string>) => (a: Answer) =>
  a.kind !== 'choice' || a.value === right ? null : wrong[a.value] ?? 'Pas tout à fait. Relis la fiche.'

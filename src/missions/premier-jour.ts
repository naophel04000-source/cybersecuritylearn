import { deviceById, isIp, sameNetwork } from '../engine/network'
import type { Answer, Mission, World } from '../engine/mission'

/** Générateur à graine : même partie après un rechargement, adresses neuves quand on rejoue. */
function random(seed: number) {
  let s = seed >>> 0
  return (min: number, max: number) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return min + (Math.floor(s / 65536) % (max - min + 1))
  }
}

export const SELF = 'poste'
const ipOf = (w: World, id: string) => deviceById(w.net, id).nics[0]!.ip

function build(seed: number): World {
  const pick = random(seed)
  const lan = pick(10, 99)
  const cams = lan + pick(1, 50)
  const mac = () => ['02', ...Array.from({ length: 5 }, () => pick(0, 255).toString(16).padStart(2, '0'))].join(':')
  const nic = (ip: string, on: string, dev = 'eth0') => ({ dev, ip, prefix: 24, mac: mac(), lan: on })
  const gateway = `192.168.${lan}.${pick(0, 1) ? 1 : 254}`
  return {
    self: SELF,
    net: {
      lans: { bureau: 'switch', cameras: null, internet: null },
      devices: [
        { id: 'poste', name: 'Ton poste', gateway, nics: [nic(`192.168.${lan}.${pick(20, 99)}`, 'bureau')] },
        { id: 'imprimante', name: 'Imprimante', gateway, nics: [nic(`192.168.${lan}.${pick(100, 149)}`, 'bureau')] },
        { id: 'serveur', name: 'Serveur', gateway, nics: [nic(`192.168.${lan}.${pick(5, 15)}`, 'bureau')] },
        { id: 'camera', name: 'Caméra', gateway: `192.168.${cams}.1`, nics: [nic(`192.168.${cams}.${pick(20, 99)}`, 'cameras')] },
        {
          id: 'router', name: 'Router', gateway: '203.0.113.1',
          nics: [nic(gateway, 'bureau'), nic(`192.168.${cams}.1`, 'cameras', 'eth1'), nic('203.0.113.2', 'internet', 'eth2')],
        },
        { id: 'phare', name: 'Internet', gateway: '203.0.113.2', nics: [nic('203.0.113.1', 'internet')] },
      ],
    },
  }
}

/** Adresse attendue sur le plan ; le « /24 » recopié est accepté. */
function checkAddress(answer: Answer, world: World, id: string, wrong: (value: string) => string) {
  if (answer.kind !== 'label') return null
  const value = answer.value.trim().replace(/\/24$/, '')
  if (value === ipOf(world, id)) return null
  if (!isIp(value)) return 'Une adresse IP, c’est quatre nombres séparés par des points.'
  return wrong(value)
}

const NEIGHBOURS = ['imprimante', 'serveur', 'camera', 'phare']

export const premierJour: Mission = {
  id: 'premier-jour',
  title: 'Premier jour',
  xp: 100,
  build,
  steps: [
    {
      say: 'Bienvenue ! Il manque ton poste sur le plan du [réseau].',
      goal: 'Tape `ip a`, puis note [l’adresse] de ton poste sur le plan.',
      expects: 'label',
      target: 'poste',
      mark: 'address',
      hints: ['Ignore lo : c’est le poste qui se parle à lui-même.', 'Regarde la ligne surlignée, après « inet ».', 'C’est le nombre entre « inet » et « /24 ».'],
      check: (a, w) => checkAddress(a, w, 'poste', (v) =>
        v.startsWith('127.') ? '127.0.0.1, c’est ton poste qui se parle à lui-même. Regarde eth0.'
          : v.endsWith('.255') ? 'Ça, c’est l’adresse qui parle à tout le monde. Regarde juste après « inet ».'
            : 'Ce n’est pas l’adresse de ton poste. Regarde après « inet ».'),
      solution: (w) => ({ kind: 'label', device: 'poste', value: ipOf(w, 'poste') }),
    },
    {
      say: '/24 veut dire : les trois premiers nombres désignent le réseau.',
      goal: 'Clique sur les appareils du même réseau que toi.',
      expects: 'select',
      choices: NEIGHBOURS,
      hints: ['Compare les adresses avec la tienne.', 'Les trois premiers nombres doivent être identiques.', 'Ce sont l’imprimante et le serveur.'],
      check: (a, w) => {
        if (a.kind !== 'select') return null
        const mine = ipOf(w, SELF)
        const expected = NEIGHBOURS.filter((id) => sameNetwork(ipOf(w, id), mine, 24))
        const extra = a.devices.find((id) => !expected.includes(id))
        if (extra) return `${deviceById(w.net, extra).name} : ses trois premiers nombres sont différents des tiens.`
        return a.devices.length < expected.length ? 'Il en manque au moins un.' : null
      },
      solution: () => ({ kind: 'select', devices: ['imprimante', 'serveur'] }),
    },
    {
      say: 'Pour joindre les autres réseaux, ton poste passe par une [passerelle].',
      goal: 'Tape `ip route`, puis note l’adresse du [router].',
      expects: 'label',
      target: 'router',
      mark: 'gateway',
      hints: ['« default » veut dire : pour tout le reste.', 'Regarde la ligne surlignée, après « via ».', 'C’est l’adresse entre « default via » et « dev ».'],
      check: (a, w) => checkAddress(a, w, 'router', (v) =>
        v === ipOf(w, SELF) ? 'Ça, c’est ton poste. Cherche la ligne « default ».'
          : v.endsWith('.0') ? 'Ça, c’est le nom du réseau entier. Cherche la ligne « default ».'
            : 'Ce n’est pas la passerelle. Regarde après « via ».'),
      solution: (w) => ({ kind: 'label', device: 'router', value: ipOf(w, 'router') }),
    },
    {
      say: 'La caméra du quai est sur un autre réseau. Elle répond ?',
      goal: 'Envoie un [ping] à la caméra et suis le paquet.',
      expects: 'ping',
      hints: ['ping s’écrit avec une adresse derrière.', 'L’adresse de la caméra est sur le plan.', 'Tape ping, un espace, puis l’adresse de la caméra.'],
      check: (a, w) => {
        if (a.kind !== 'ping') return null
        if (a.to === ipOf(w, 'camera') && a.ok) return null
        return a.ok ? 'Ça répond, mais ce n’est pas la caméra.' : 'Aucune réponse. Vérifie l’adresse de la caméra.'
      },
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'camera'), ok: true }),
    },
    {
      say: 'Elle répond. Ton paquet a donc changé de réseau en route.',
      goal: 'Clique sur l’appareil qui l’a fait changer de réseau.',
      expects: 'select',
      choices: ['imprimante', 'serveur', 'switch', 'router'],
      single: true,
      hints: ['Relance le ping et suis le paquet.', 'Un seul appareil touche les deux réseaux.', 'C’est le router : la passerelle de tout à l’heure.'],
      check: (a) => {
        if (a.kind !== 'select') return null
        const id = a.devices[0]
        if (id === 'router') return null
        return id === 'switch' ? 'Le switch relie les appareils d’un même réseau. Il n’en fait pas sortir.' : 'Pas lui. Relance le ping et suis le paquet.'
      },
      solution: () => ({ kind: 'select', devices: ['router'] }),
    },
  ],
  recap: [
    { term: 'Adresse IP', text: 'identifie ton poste' },
    { term: '/24', text: 'dit qui est sur ton réseau' },
    { term: 'Passerelle', text: 'mène aux autres réseaux' },
  ],
  practice: 'ip a && ip route',
}

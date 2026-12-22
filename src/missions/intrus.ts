import type { Mission } from '../engine/mission'
import { deviceById } from '../engine/network'
import { checkChoice, ipOf, macOf, office, random, SELF } from './office'

const LIE = 'Elle est différente'

export const intrus: Mission = {
  id: 'intrus',
  title: 'L’intrus',
  xp: 150,
  build: (seed, step) => {
    const world = office(seed)
    // Débranché : l'intrus disparaît du réseau et ton poste réapprend la vraie MAC.
    if (step >= 4) return world
    const pick = random(seed + 2)
    const mac = ['02', ...Array.from({ length: 5 }, () => pick(0, 255).toString(16).padStart(2, '0'))].join(':')
    const ip = ipOf(world, SELF).replace(/\d+$/, String(pick(200, 249)))
    world.net.devices.push({ id: 'intrus', name: 'Inconnu', gateway: ipOf(world, 'router'), nics: [{ dev: 'eth0', ip, prefix: 24, mac, lan: 'bureau' }] })
    deviceById(world.net, SELF).arp = [
      { ip: ipOf(world, 'serveur'), mac: macOf(world, 'serveur') },
      { ip: ipOf(world, 'router'), mac },
      { ip, mac },
    ]
    return world
  },
  steps: [
    {
      say: 'Quelqu’un a branché un boîtier cette nuit. Depuis, tout est lent.',
      goal: 'Envoie un ping à la caméra et suis le paquet.',
      expects: 'ping',
      hints: ['L’adresse de la caméra est sur le plan.', 'Regarde par où passe l’enveloppe.', 'Recopie après ping l’adresse affichée sous « Caméra ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== ipOf(w, 'camera') ? 'Ce n’est pas la caméra. Son adresse est sur le plan.' : null),
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'camera'), ok: true }),
    },
    {
      say: 'Ton paquet fait un détour par le boîtier avant d’aller au router.',
      goal: 'Va lire l’étiquette du router pour connaître sa vraie MAC.',
      expects: 'look',
      visit: 'router',
      hints: ['Le bouton « Se lever » est en bas à droite.', 'Le router est au rez-de-chaussée, près de l’escalier.', 'Clique sur le router : ton personnage y va seul.'],
      check: (a) => (a.kind === 'look' && a.device !== 'router' ? 'Ce n’est pas le router. Il a deux antennes, près de l’escalier.' : null),
      solution: () => ({ kind: 'look', device: 'router' }),
    },
    {
      say: 'Voyons si ton poste connaît bien cette MAC.',
      goal: 'Dans ta [table ARP], la MAC du router est-elle la bonne ?',
      expects: 'choice',
      mark: 'neighbours',
      options: ['C’est la même', LIE],
      table: (w) => [['Étiquette', 'IP', 'MAC'], ['Router', ipOf(w, 'router'), macOf(w, 'router')]],
      hints: ['Tu as déjà affiché cette table pour retrouver l’imprimante.', 'Tape `ip neigh` et cherche l’IP du router.', 'La MAC de cette ligne n’est pas celle de l’étiquette.'],
      check: checkChoice(LIE, { 'C’est la même': 'Compare la fin des deux MAC, sur la ligne du router.' }),
      solution: () => ({ kind: 'choice', value: LIE }),
    },
    {
      say: 'Un appareil a mis sa MAC à la place de celle du router : c’est l’attaque [ARP spoofing].',
      goal: 'Trouve à qui est cette MAC, puis clique sur l’appareil pour le débrancher.',
      expects: 'select',
      single: true,
      mark: 'neighbours',
      choices: ['imprimante', 'serveur', 'router', 'intrus'],
      hints: ['Dans ta table, cette MAC apparaît deux fois.', 'La deuxième ligne donne la vraie IP du menteur.', 'C’est l’appareil « Inconnu » : son IP est sur le plan.'],
      check: (a) => {
        if (a.kind !== 'select' || a.devices[0] === 'intrus') return null
        return a.devices[0] === 'router' ? 'Le router est la victime : on lui vole sa place.' : 'Débrancher un innocent coûterait cher. Cherche la MAC en double.'
      },
      solution: () => ({ kind: 'select', devices: ['intrus'] }),
    },
    {
      say: 'Débranché. On ne s’arrête jamais là : il faut vérifier.',
      goal: 'Envoie encore un paquet à la caméra et vérifie son trajet.',
      expects: 'ping',
      hints: ['`ping` ou `traceroute` : les deux conviennent.', 'L’adresse de la caméra est sur le plan.', 'Recopie après ping l’adresse affichée sous « Caméra ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== ipOf(w, 'camera') ? 'Ce trajet ne prouve rien. Refais le test du début, vers la caméra.' : null),
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'camera'), ok: true }),
    },
  ],
  recap: [
    { term: 'Attaque', text: 'l’intrus met sa MAC sur l’IP du router' },
    { term: 'Indice', text: 'une même MAC pour deux IP' },
    { term: 'Réflexe', text: 'comparer, débrancher, revérifier' },
  ],
  practice: 'ip route && ip neigh',
}

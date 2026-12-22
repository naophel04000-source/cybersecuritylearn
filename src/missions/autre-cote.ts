import type { Mission, World } from '../engine/mission'
import { deviceById } from '../engine/network'
import { checkChoice, ipOf, macOf, office, SELF } from './office'

/** MAC du router côté caméras : chacune de ses cartes a la sienne. */
const farMac = (w: World) => deviceById(w.net, 'router').nics[1]!.mac
const CHANGED = 'Les adresses MAC'

export const autreCote: Mission = {
  id: 'autre-cote',
  title: 'De l’autre côté du router',
  xp: 120,
  build: (seed) => office(seed),
  steps: [
    {
      say: 'La caméra est sur un autre réseau. Suivons un paquet de près.',
      goal: 'Envoie un ping à la caméra.',
      expects: 'ping',
      hints: ['Son adresse est sur le plan.', 'La commande : ping, un espace, puis l’adresse.', 'Recopie après ping l’adresse affichée sous « Caméra ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== ipOf(w, 'camera') ? 'Ce n’est pas la caméra. Son adresse est sur le plan.' : null),
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'camera'), ok: true }),
    },
    {
      say: 'Ton paquet vise l’IP de la caméra. Mais quelle est cette [adresse MAC] d’arrivée ?',
      goal: 'Cherche-la dans ta [table ARP], puis clique sur l’appareil qui la porte.',
      expects: 'select',
      single: true,
      choices: ['imprimante', 'serveur', 'router', 'camera'],
      mark: 'neighbours',
      table: (w) => [['Ton paquet', 'Au départ'], ['IP arrivée', ipOf(w, 'camera')], ['MAC arrivée', macOf(w, 'router')]],
      hints: ['`ip neigh` dit quelle IP va avec cette MAC.', 'Retrouve ensuite cette IP sur le plan.', 'C’est le router : la sortie de ton réseau.'],
      check: (a) => {
        if (a.kind !== 'select' || a.devices[0] === 'router') return null
        return a.devices[0] === 'camera' ? 'La caméra est sur un autre réseau : ton poste ne connaît pas sa MAC.' : 'Pas lui. Cherche cette MAC dans ta table ARP.'
      },
      solution: () => ({ kind: 'select', devices: ['router'] }),
    },
    {
      say: 'Le router reçoit le paquet, puis le renvoie sur le réseau des caméras.',
      goal: 'Compare avant et après le router. Qu’est-ce qui a changé ?',
      expects: 'choice',
      options: [CHANGED, 'Les adresses IP', 'Tout'],
      table: (w) => [
        ['', 'Avant', 'Après'],
        ['IP départ', ipOf(w, SELF), ipOf(w, SELF)],
        ['IP arrivée', ipOf(w, 'camera'), ipOf(w, 'camera')],
        ['MAC départ', macOf(w, SELF), farMac(w)],
        ['MAC arrivée', macOf(w, 'router'), macOf(w, 'camera')],
      ],
      hints: ['Compare chaque ligne, de gauche à droite.', 'Les deux premières lignes sont identiques.', 'Seules les adresses MAC ont changé.'],
      check: checkChoice(CHANGED, { 'Les adresses IP': 'Relis les deux premières lignes : elles sont identiques.', Tout: 'Pas tout. Relis les deux premières lignes.' }),
      solution: () => ({ kind: 'choice', value: CHANGED }),
    },
    {
      say: 'L’IP dit où finir. La MAC dit à qui donner le paquet maintenant.',
      goal: 'La caméra te répond. Qui reçoit son paquet en premier ? Clique dessus.',
      expects: 'select',
      single: true,
      choices: ['poste', 'router', 'phare'],
      hints: ['La caméra a la même règle que ton poste.', 'Tu n’es pas sur son réseau : il lui faut une sortie.', 'C’est encore le router, sa passerelle à elle.'],
      check: (a) => {
        if (a.kind !== 'select' || a.devices[0] === 'router') return null
        return a.devices[0] === 'poste' ? 'Tu es sur un autre réseau : elle ne peut pas te joindre directement.' : 'Internet n’est pas sur ce trajet. Relance le ping et suis le paquet.'
      },
      solution: () => ({ kind: 'select', devices: ['router'] }),
    },
  ],
  recap: [
    { term: 'IP', text: 'reste la même sur ce trajet' },
    { term: 'MAC', text: 'change à chaque réseau' },
    { term: 'Router', text: 'passe le paquet à l’étape suivante' },
  ],
  practice: 'ip neigh',
}

import type { Mission } from '../engine/mission'
import { deviceById } from '../engine/network'
import { checkAddress, checkChoice, ipOf, macOf, office, random, SELF } from './office'

const old = (w: { plan?: Record<string, string> }) => w.plan!.imprimante!
const FAILED = 'FAILED : personne n’a répondu'

export const imprimante: Mission = {
  id: 'imprimante',
  title: 'L’imprimante muette',
  xp: 120,
  build: (seed, step) => {
    const world = office(seed)
    const printer = deviceById(world.net, 'imprimante').nics[0]!
    const before = printer.ip
    printer.ip = before.replace(/\d+$/, String(random(seed + 1)(150, 199)))
    deviceById(world.net, SELF).arp = ['serveur', 'imprimante', 'router'].map((id) => ({ ip: ipOf(world, id), mac: macOf(world, id) }))
    // Le plan garde l'ancienne adresse jusqu'à ce que le joueur le corrige.
    return step <= 3 ? { ...world, plan: { imprimante: before } } : world
  },
  steps: [
    {
      who: 'Léa',
      say: 'Plus personne n’arrive à imprimer. L’imprimante est pourtant allumée.',
      goal: 'Envoie un [ping] à l’imprimante, avec l’adresse du plan.',
      expects: 'ping',
      hints: ['L’adresse est sur le plan du réseau.', 'La commande : ping, un espace, puis l’adresse.', 'Recopie après ping l’adresse affichée sous « Imprimante ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== old(w) ? 'Ce n’est pas l’adresse de l’imprimante sur le plan.' : null),
      solution: (w) => ({ kind: 'ping', to: old(w), ok: false }),
    },
    {
      say: 'Pour livrer un paquet, ton poste cherche quelle [adresse MAC] va avec l’adresse IP.',
      goal: 'Tape `ip neigh`. Que dit la ligne de cette adresse ?',
      expects: 'choice',
      mark: 'neighbours',
      options: ['REACHABLE : elle est joignable', FAILED],
      hints: ['Cherche la ligne qui commence par l’adresse du plan.', 'Lis le dernier mot de cette ligne.', 'Elle finit par FAILED : aucune MAC trouvée.'],
      check: checkChoice(FAILED, { 'REACHABLE : elle est joignable': 'Ça, ce sont les autres appareils. Cherche l’adresse que tu viens de tester.' }),
      solution: () => ({ kind: 'choice', value: FAILED }),
    },
    {
      say: 'Personne ne répond à cette adresse. L’imprimante en a peut-être changé.',
      goal: 'Lève-toi et va lire l’étiquette de l’imprimante.',
      expects: 'look',
      visit: 'imprimante',
      hints: ['Le bouton « Se lever » est en bas à droite.', 'L’imprimante est à l’étage, à droite.', 'Clique sur l’imprimante : ton personnage y va seul.'],
      check: (a) => (a.kind === 'look' && a.device !== 'imprimante' ? 'Ce n’est pas l’imprimante. Elle est à l’étage.' : null),
      solution: () => ({ kind: 'look', device: 'imprimante' }),
    },
    {
      say: 'L’adresse IP peut changer. La MAC, elle, reste sur l’appareil.',
      goal: 'Retrouve cette MAC dans ta [table ARP] et note la nouvelle adresse sur le plan.',
      expects: 'label',
      target: 'imprimante',
      mark: 'neighbours',
      table: (w) => [['Étiquette', 'Adresse MAC'], ['Imprimante', macOf(w, 'imprimante')]],
      hints: ['La table s’affiche avec `ip neigh`.', 'Compare la fin de chaque MAC avec l’étiquette.', 'Note l’adresse au début de la ligne qui contient cette MAC.'],
      check: (a, w) => checkAddress(a, w, 'imprimante', (v) => (v === old(w) ? 'C’est l’ancienne adresse. Cherche la MAC de l’étiquette.' : 'Cette ligne porte une autre MAC. Compare avec l’étiquette.')),
      solution: (w) => ({ kind: 'label', device: 'imprimante', value: ipOf(w, 'imprimante') }),
    },
    {
      say: 'Trouvé ! Le [DHCP] lui avait donné une nouvelle adresse.',
      goal: 'Vérifie : envoie un ping à sa nouvelle adresse.',
      expects: 'ping',
      hints: ['Le plan est maintenant à jour.', 'Utilise ping avec l’adresse que tu viens de noter.', 'Recopie après ping l’adresse affichée sous « Imprimante ».'],
      check: (a, w) => (a.kind === 'ping' && a.to !== ipOf(w, 'imprimante') ? 'Pas celle-là. Prends la nouvelle adresse, sur le plan.' : null),
      solution: (w) => ({ kind: 'ping', to: ipOf(w, 'imprimante'), ok: true }),
    },
  ],
  recap: [
    { term: 'MAC', text: 'identifie la carte réseau' },
    { term: 'ARP', text: 'trouve la MAC derrière une IP' },
    { term: 'FAILED', text: 'personne n’a répondu à cette IP' },
  ],
  practice: 'ip neigh',
}

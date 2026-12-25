import type { Demo } from './demo'
import type { Machine } from '../engine/machine'
import type { Mission, World } from '../engine/mission'
import { allowed, inTunnel, knows, readRoot, rulesOf, setPassword, tunnel, udpOpen, WG, wgKey } from '../engine/host'
import { carries, dotted, etage, isSaved, live, long, portOf, save, short, UPLINK, verdict, wired, type Port, type Switch } from '../engine/switch'
import { act, demo, find, pick, put, rules, server, shown, user, withKey, type Setup } from './level'
import { AUTH, at, auth, clock, dice, entered, failed, foes } from './logs'
import { ipOf, office } from './office'

/** Blue Team, réseau d'entreprise : des VLAN, des prises gardées, un VPN. Un intrus qui entre ne va pas loin. */
export const SWITCH = 'switch.quai9.lan'
const GO = `ssh admin@${SWITCH}`
const DESK = 'Le switch, d’abord : `ssh admin@switch.quai9.lan`, puis `enable`.'

/** La clé du poste ouvre tout ce qu'on administre, et chaque machine est déjà connue. */
export const ready: Setup = (m, w) => {
  withKey(m, w)
  if (m.device === 'poste') put(m, '/home/tech/.ssh/known_hosts', w.net.devices.filter((d) => d.os || d.id === 'serveur').map((d) => `${d.nics[0]!.ip} ssh-ed25519\n`).join(''), 'tech', 0o600)
}
const onSwitch = (prepare: (s: Switch, w: World) => void): Setup => (m, w) => {
  ready(m, w)
  if (!m.ios) return
  prepare(m.ios, w)
  save(m)
}
/** Une démonstration se lit avant d'être jouée : le switch y est alors tel qu'il sort du carton. */
const box = (w: World) => w.net.hosts?.['switch-etage'] ?? etage(w.net, 'switch-etage')
const sw = (w: World) => box(w).ios!
/** La prise d'un appareil, comme on l'écrit et comme un joueur peut la répondre. */
const plug = (w: World, device: string) => portOf(sw(w), device)!
const plugNames = (p: Port) => [short(p), long(p), String(p.id), `0/${p.id}`]
/** Une prise en service que le joueur vient d'éteindre par erreur. */
const cut = (w: World, ...fine: Port[]) => sw(w).ports.find((p) => p.off && (p.device || p.id === UPLINK) && !fine.includes(p))
const oops = (p: Port) => `Tu viens d’éteindre ${p.description || short(p)}, prise ${short(p)}. Rallume-la : \`no shutdown\`.`
const lab = 'Packet Tracer, le simulateur gratuit de Cisco'
const NAMES: [number, string][] = [[10, 'QUAI'], [20, 'COMPTA'], [30, 'VISITEURS']]
/** Les trois réseaux, chacun à sa place : ce que les premiers niveaux du chapitre construisent. */
function split(s: Switch) {
  for (const [id, name] of NAMES) s.vlans[id] = name
  for (const p of s.ports) if (p.device) Object.assign(p, { mode: 'access', vlan: p.device === 'lea' ? 20 : p.device === 'borne' ? 30 : 10 })
  Object.assign(s.far, { poste: 10, serveur: 10, sauvegardes: 20 })
}
const lesson = (seed: number, beats: Demo['beats'], setup: Setup = ready) => demo(seed, beats, { setup })

export const premierSwitch: Mission = {
  id: 'premier-switch',
  title: 'Le premier switch',
  xp: 120,
  build: (seed) => office(seed),
  setup: ready,
  steps: [
    act({
      say: 'Tous les câbles de l’étage arrivent sur un [switch]. Il se règle à distance, comme un serveur.',
      goal: 'Connecte-toi : `ssh admin@switch.quai9.lan`.',
      hints: ['Même commande que pour le serveur, autre nom.', 'admin, puis @, puis switch.quai9.lan.', 'Tape `ssh admin@switch.quai9.lan`.'],
      solve: () => [GO],
      done: (a) => (a.machine.ios ? null : ''),
    }),
    find({
      say: 'Ici, plus de Linux : ce switch parle Cisco IOS. Chaque prise s’appelle Gi0/ et son numéro.',
      goal: 'Sur quelle prise est branchée Nina ? `show interfaces status`',
      hints: ['Une ligne par prise, un nom dans la deuxième colonne.', 'Repère Nina, puis lis le début de la ligne.', 'Tape `show interfaces status` : la réponse commence par Gi0/.'],
      solve: () => ['show interfaces status'],
      value: (w) => plugNames(plug(w, 'nina')),
      wrong: 'Lis la ligne de Nina : la prise est tout à gauche.',
    }),
    act({
      say: 'Le signe `>` veut dire : tu peux regarder, pas régler. Il faut monter d’un cran.',
      goal: 'Passe en mode administrateur : `enable`.',
      hints: ['Un seul mot.', 'Le signe à la fin de la ligne doit devenir #.', 'Tape `enable`.'],
      solve: () => ['enable'],
      done: (a) => (a.machine.ios && a.machine.cli && a.machine.cli.mode !== 'user' ? null : a.machine.ios ? '' : 'Reviens sur le switch : `ssh admin@switch.quai9.lan`.'),
    }),
    find({
      say: 'Un [VLAN] coupe un switch en plusieurs réseaux. Seuls les membres du même VLAN se parlent.',
      goal: 'Dans quel VLAN est l’imprimante ? `show vlan brief`',
      hints: ['À droite, les prises. À gauche, le VLAN.', 'Il n’y a qu’un VLAN sur ce switch.', 'Tape `show vlan brief` : toutes les prises sont dans le 1.'],
      solve: () => ['show vlan brief'],
      value: () => ['1', 'default'],
      wrong: 'Le numéro du VLAN est tout à gauche de la ligne.',
    }),
    pick({
      say: 'Paie, grue, imprimante, téléphones des visiteurs : tout le monde partage le VLAN 1.',
      goal: 'Quel est le danger ?',
      among: [['Un PC piégé peut viser tous les autres', null], ['L’imprimante devient plus lente', 'Un peu de bruit en plus, oui. Mais pense à un attaquant.'], ['Le switch peut tomber en panne', 'Il est fait pour ça. Pense plutôt à qui peut parler à qui.']],
      hints: ['Personne ne sépare les visiteurs de la paie.', 'Un seul poste infecté suffit. Que peut-il joindre ?', 'Tout : un PC piégé peut viser tous les autres.'],
    }),
  ],
  recap: [
    { term: 'enable', text: 'de > à # ; en vrai, un mot de passe est demandé' },
    { term: 'show', text: 'regarde, sans rien changer' },
    { term: 'VLAN 1', text: 'tout le monde ensemble, par défaut' },
  ],
  practice: 'show vlan brief',
  lab,
  demos: [lesson(1501, (w) => [
    { say: 'Un switch n’a ni écran ni clavier. On le règle de loin, par SSH.', cmd: GO, spot: 'switch-etage' },
    { say: 'Le point d’interrogation montre ce qu’on peut taper ici.', cmd: '?', mark: 'enable' },
    { say: 'Le tableau des prises : le nom, puis l’état.', cmd: 'show interfaces status', mark: 'Imprimante' },
    { say: 'Les mots s’abrègent, tant qu’un seul correspond. Voici la même commande.', cmd: 'sh int status', mark: 'connected' },
    { say: 'enable ouvre les droits : le > devient #.', cmd: 'enable' },
    { say: 'Quelle carte réseau est sur quelle prise ? Le switch le sait, il l’a appris tout seul.', cmd: 'show mac address-table', mark: dotted(plug(w, 'lea').mac!) },
  ])],
}

export const vlanCompta: Mission = {
  id: 'vlan-compta',
  title: 'La compta à part',
  xp: 150,
  build: (seed) => office(seed),
  setup: ready,
  steps: [
    act({
      say: 'Léa manipule les salaires. On l’isole du reste, sans tirer un seul câble.',
      goal: 'Sur le switch, crée le VLAN 20 et nomme-le COMPTA.',
      hints: [DESK, 'Ouvre les réglages avec `configure terminal`. Ensuite, le VLAN, puis son nom.', 'Tape `vlan 20`, puis `name COMPTA`.'],
      solve: () => [GO, 'enable', 'configure terminal', 'vlan 20', 'name COMPTA'],
      done: (_, w) => {
        const { vlans } = sw(w)
        const other = Object.keys(vlans).find((id) => id !== '20' && /compta/i.test(vlans[id]!))
        return /^compta$/i.test(vlans[20] ?? '') ? null : other ? `COMPTA porte le numéro ${other}. Ici, on veut le 20.` : ''
      },
    }),
    act({
      say: 'Un VLAN vide ne protège personne. Il faut y ranger la prise de Léa.',
      goal: 'Place la prise de Léa dans le VLAN 20. `do show interfaces status` te dit laquelle.',
      hints: ['Ouvre sa prise : `interface gi0/…`, avec son numéro.', 'Une prise pour un seul appareil : `switchport mode access`.', 'Ensuite, tape `switchport access vlan 20`.'],
      solve: (w) => ['do show interfaces status', `interface ${short(plug(w, 'lea'))}`, 'switchport mode access', 'switchport access vlan 20'],
      done: (_, w) => {
        const lea = plug(w, 'lea')
        const wrong = sw(w).ports.find((p) => p !== lea && p.vlan === 20)
        if (wrong) return `Tu as rangé ${wrong.description || short(wrong)} dans la compta. Annule : \`no switchport access vlan\`.`
        return lea.vlan !== 20 ? (lea.vlan === 1 ? '' : `Léa est dans le VLAN ${lea.vlan}. On veut le 20.`) : lea.mode === 'access' ? null : 'Presque. Fixe aussi son rôle : `switchport mode access`.'
      },
    }),
    act({
      say: 'Rien n’est encore enregistré : à la première coupure de courant, tout disparaît.',
      goal: 'Quitte les réglages avec `end`, puis enregistre : `write memory`.',
      hints: ['Le signe doit redevenir # tout seul.', 'write memory s’abrège en wr.', 'Tape `end`, puis `write memory`.'],
      solve: () => ['end', 'write memory'],
      done: (_, w) => (isSaved(box(w)) ? null : ''),
    }),
    act({
      say: 'Vérifie depuis ton poste, resté dans le VLAN 1.',
      goal: 'Reviens avec `exit`, puis envoie un ping à Léa. Il doit échouer.',
      table: (w) => [['Appareil', 'Adresse'], ['Poste de Léa', ipOf(w, 'lea')]],
      hints: ['exit ferme la connexion au switch.', 'ping, une espace, puis l’adresse de la fiche.', 'Tape `exit`, puis ping et l’adresse de Léa.'],
      solve: (w) => ['exit', `ping ${ipOf(w, 'lea')}`],
      done: (a, w) => (!shown(a, ipOf(w, 'lea')) ? '' : shown(a, '100% packet loss') || shown(a, '0 percent') ? null : 'Elle répond encore : sa prise n’est pas dans le VLAN 20.'),
    }),
    pick({
      say: 'Bonne nouvelle, ça échoue. Mais Léa a besoin du serveur des factures, dans un autre VLAN.',
      goal: 'Qui peut relier deux VLAN ?',
      among: [['Un câble entre deux prises', 'Il recollerait les deux VLAN : adieu la séparation.'], ['Un router, avec des règles', null], ['Personne : il faut un autre switch', 'Même avec deux switchs, il faudrait un appareil entre les deux réseaux.']],
      hints: ['Deux VLAN, ce sont deux réseaux.', 'Quel appareil relie des réseaux ?', 'Le router. Et ses règles choisissent ce qui passe.'],
    }),
  ],
  recap: [
    { term: 'vlan 20', text: 'crée le réseau séparé' },
    { term: 'switchport access vlan', text: 'y range une prise' },
    { term: 'write memory', text: 'sinon, tout s’efface au redémarrage' },
  ],
  practice: 'configure terminal ; vlan 20 ; name COMPTA',
  lab,
  demos: [lesson(1511, (w) => [
    { say: 'Je mets l’imprimante à part. D’abord, le switch et ses droits.', cmd: GO },
    { say: 'Le mode administrateur.', cmd: 'enable' },
    { say: 'Pour changer un réglage, j’entre dans la configuration. L’invite change.', cmd: 'configure terminal' },
    { say: 'Un VLAN, c’est un numéro.', cmd: 'vlan 40' },
    { say: 'Et un nom, pour les humains.', cmd: 'name IMPRESSION' },
    { say: 'Maintenant, la prise de l’imprimante.', cmd: `interface ${short(plug(w, 'imprimante'))}` },
    { say: 'Une prise pour un seul appareil : mode access.', cmd: 'switchport mode access' },
    { say: 'Je la range dans le VLAN 40.', cmd: 'switchport access vlan 40' },
    { say: 'do permet de regarder sans quitter les réglages. L’imprimante est bien seule.', cmd: 'do show vlan brief', mark: 'IMPRESSION' },
  ])],
}

const probe = (w: World) => `02:00:5e:00:0c:${dice(w)(16, 99).toString(16).padStart(2, '0')}`
const ROOM = 'Salle reunion'
const room = (w: World) => sw(w).ports.find((p) => p.id === 6)!

export const boutDuCable: Mission = {
  id: 'bout-du-cable',
  title: 'Au bout du câble',
  xp: 140,
  build: (seed) => office(seed),
  setup: onSwitch((s, w) => Object.assign(s.ports[5]!, { mac: probe(w), description: ROOM })),
  steps: [
    find({
      say: 'Une machine inconnue fouille le réseau depuis ce matin. On n’a que son [adresse MAC].',
      goal: 'Sur quelle prise est-elle ? Sur le switch : `show mac address-table`.',
      table: (w) => [['Appareil', 'Adresse MAC'], ['Inconnu', probe(w)]],
      hints: [DESK, 'Cisco écrit la même adresse en trois groupes de quatre, avec des points.', 'Tape `show mac address-table` : cherche la fin de l’adresse, puis lis la prise à droite.'],
      solve: () => [GO, 'enable', 'show mac address-table'],
      value: (w) => plugNames(room(w)),
      wrong: 'Compare les quatre derniers caractères de l’adresse, puis lis la colonne Ports.',
    }),
    find({
      say: 'Une prise, c’est un endroit réel. Un bon technicien l’a étiquetée.',
      goal: 'Quel endroit est écrit pour cette prise ?',
      hints: ['Le tableau des prises, avec les noms.', 'Une commande déjà vue : show interfaces status.', 'Tape `show interfaces status` et lis la colonne Name.'],
      solve: () => ['show interfaces status'],
      value: () => [ROOM, 'Salle de réunion', 'reunion'],
      wrong: 'Lis la deuxième colonne, sur la ligne de cette prise.',
    }),
    act({
      say: 'La salle est vide, personne n’est en réunion. On coupe d’abord, on cherche ensuite.',
      goal: 'Éteins cette prise, et elle seule : `shutdown`.',
      hints: ['Il faut être dans les réglages : `configure terminal`.', 'Puis ouvrir la prise : interface, et son nom.', 'Tape `configure terminal`, `interface gi0/6`, puis `shutdown`.'],
      solve: () => ['configure terminal', 'interface gi0/6', 'shutdown'],
      done: (_, w) => { const wrong = cut(w); return wrong ? oops(wrong) : room(w).off ? null : '' },
    }),
    act({
      say: 'Dans six mois, quelqu’un se demandera pourquoi cette prise est morte. Laisse un mot.',
      goal: 'Change son étiquette avec `description`, puis enregistre tout.',
      hints: ['Dans la prise : description, puis ton texte.', 'Ensuite `end`, puis `write memory`.', 'Tape `description Coupee le 12 janvier`, `end`, `write memory`.'],
      solve: () => ['description Coupee le 12 janvier', 'end', 'write memory'],
      done: (_, w) => { const p = room(w); return [ROOM, ''].includes(p.description) ? (isSaved(box(w)) && p.off ? 'Enregistré, mais l’étiquette n’a pas changé.' : '') : isSaved(box(w)) ? null : '' },
    }),
    pick({
      say: 'Timo monte voir. Derrière l’écran de la salle, il trouve un petit boîtier noir.',
      goal: 'Qu’en faites-vous ?',
      among: [['Le rebrancher pour voir ce qu’il fait', 'Il recommencerait à fouiller, et préviendrait peut-être son maître.'], ['Le jeter', 'C’est une preuve : il peut dire qui l’a posé.'], ['Le garder intact, pour l’enquête', null]],
      hints: ['Il est peut-être la seule trace de l’intrus.', 'Une preuve ne se touche pas.', 'On le garde intact, avec la date et l’endroit.'],
    }),
  ],
  recap: [
    { term: 'show mac address-table', text: 'de l’adresse MAC à la prise' },
    { term: 'shutdown', text: 'coupe une prise, à distance' },
    { term: 'description', text: 'une étiquette fait gagner des heures' },
  ],
  practice: 'show mac address-table',
  lab,
  demos: [lesson(1521, (w) => [
    { say: 'Je cherche où est branché Timo. Mon poste connaît son adresse MAC s’il l’a contacté.', cmd: `ping ${ipOf(w, 'timo')}` },
    { say: 'La voilà, avec des deux-points.', cmd: 'ip neigh', mark: plug(w, 'timo').mac! },
    { say: 'Je passe sur le switch.', cmd: GO },
    { say: 'La même adresse, écrite façon Cisco. Au bout de la ligne : la prise.', cmd: 'show mac address-table', mark: dotted(plug(w, 'timo').mac!) },
    { say: 'Et l’étiquette confirme : c’est bien Timo.', cmd: 'show interfaces status', mark: 'Timo' },
    { say: 'Une prise s’éteint avec shutdown et se rallume avec no shutdown.', table: [['Commande', 'Effet'], ['shutdown', 'prise éteinte'], ['no shutdown', 'prise rallumée']] },
  ])],
}

const stranger = (w: World) => `02:00:5e:00:0d:${dice(w)(16, 99).toString(16).padStart(2, '0')}`
export const prisesLibres: Mission = {
  id: 'prises-libres',
  title: 'Les prises libres',
  xp: 160,
  build: (seed) => office(seed),
  setup: onSwitch((s, w) => { portOf(s, 'timo')!.visitor = stranger(w) }),
  steps: [
    find({
      say: 'Un visiteur trouve une prise libre et y branche son PC : le voilà dans ton réseau.',
      goal: 'Sur le switch, combien de prises sont libres ?',
      hints: [DESK, 'Dans `show interfaces status`, une prise libre est notée notconnect.', 'Tape `show interfaces status` : il y en a deux.'],
      solve: () => [GO, 'enable', 'show interfaces status'],
      value: () => '2',
      wrong: 'Compte les lignes marquées notconnect.',
    }),
    act({
      say: 'Une prise qui ne sert à rien n’a pas besoin d’être allumée.',
      goal: 'Éteins gi0/6 et gi0/7 d’un seul coup, avec `interface range`.',
      hints: ['Dans les réglages : `configure terminal`.', 'interface range, puis gi0/6-7.', 'Tape `interface range gi0/6-7`, puis `shutdown`.'],
      solve: () => ['configure terminal', 'interface range gi0/6-7', 'shutdown'],
      done: (_, w) => { const wrong = cut(w); return wrong ? oops(wrong) : sw(w).ports.filter((p) => [6, 7].includes(p.id)).every((p) => p.off) ? null : '' },
    }),
    act({
      say: 'Timo travaille dans un lieu de passage. Sa prise ne doit reconnaître que son PC.',
      goal: 'Protège la prise de Timo : `switchport port-security`, puis `switchport port-security mac-address sticky`.',
      hints: ['Ouvre sa prise, comme pour Léa. Son numéro : `do show interfaces status`.', 'Une prise se protège en mode access : `switchport mode access`.', 'Ensuite, tape les deux commandes de la consigne.'],
      solve: (w) => [`interface ${short(plug(w, 'timo'))}`, 'switchport mode access', 'switchport port-security', 'switchport port-security mac-address sticky'],
      done: (_, w) => {
        const p = plug(w, 'timo')
        const other = sw(w).ports.find((x) => x !== p && x.secure?.on)
        return p.secure?.on && p.secure.sticky ? null : p.secure?.on ? '' : other ? `Tu protèges ${other.description || short(other)}. Timo est sur une autre prise.` : ''
      },
    }),
    find({
      say: 'Quitte les réglages avec `end`. Regarde bien : quelqu’un vient de débrancher Timo.',
      goal: 'Quelle est l’adresse MAC de l’inconnu ?',
      hints: ['Le switch vient d’écrire deux lignes d’alerte.', 'caused by MAC address : l’adresse est juste après.', 'Relis-la avec `show port-security interface` et le numéro de Timo : Last Source Address.'],
      solve: () => ['end'],
      value: (w) => { const mac = stranger(w); return [dotted(mac), mac, dotted(mac).slice(-4)] },
      wrong: 'Trois groupes de quatre caractères, séparés par des points.',
    }),
    act({
      say: 'Le switch a coupé la prise tout seul. L’inconnu est parti, mais elle reste éteinte.',
      goal: 'Rallume la prise de Timo : `shutdown`, puis `no shutdown`.',
      hints: ['Son état est err-disabled : elle attend un humain.', 'Dans la prise de Timo, éteins d’abord, rallume ensuite.', 'Tape `configure terminal`, ouvre sa prise, puis `shutdown` et `no shutdown`.'],
      solve: (w) => ['configure terminal', `interface ${short(plug(w, 'timo'))}`, 'shutdown', 'no shutdown'],
      done: (_, w) => { const p = plug(w, 'timo'); return !p.secure?.on ? 'La prise de Timo n’est plus protégée : `switchport port-security`.' : live(p) && p.secure.macs.includes(p.mac ?? '') ? null : '' },
    }),
  ],
  recap: [
    { term: 'Prise libre', text: 'prise éteinte' },
    { term: 'port-security', text: 'une prise, un appareil connu' },
    { term: 'err-disabled', text: 'coupée par le switch : shutdown, no shutdown' },
  ],
  practice: 'show port-security',
  lab,
  demos: [lesson(1531, (w) => [
    { say: 'Je protège la prise de l’imprimante, au bord du couloir.', cmd: GO },
    { say: 'Les droits.', cmd: 'enable' },
    { say: 'Les réglages.', cmd: 'configure terminal' },
    { say: 'Sa prise.', cmd: `interface ${short(plug(w, 'imprimante'))}` },
    { say: 'La protection n’existe qu’en mode access.', cmd: 'switchport mode access' },
    { say: 'J’allume la protection : un seul appareil accepté.', cmd: 'switchport port-security' },
    { say: 'sticky, collant : il retient l’adresse déjà branchée.', cmd: 'switchport port-security mac-address sticky' },
    { say: 'Une adresse connue, aucune alerte. Un autre appareil ferait couper la prise.', cmd: 'do show port-security', mark: 'Shutdown' },
  ])],
}

export const trunk: Mission = {
  id: 'trunk',
  title: 'Un câble, trois réseaux',
  xp: 160,
  build: (seed) => office(seed),
  setup: onSwitch((s) => { split(s); Object.assign(s.ports[UPLINK - 1]!, { mode: 'access' }) }),
  steps: [
    find({
      say: 'Le switch central vient d’être changé. Depuis, tout l’étage est coupé du reste.',
      goal: 'Sur le switch d’étage : quelle prise mène au switch central ?',
      hints: [DESK, 'Dans le tableau des prises, lis les étiquettes.', 'Tape `show interfaces status` : c’est la dernière ligne.'],
      solve: () => [GO, 'enable', 'show interfaces status'],
      value: (w) => plugNames(sw(w).ports[UPLINK - 1]!),
      wrong: 'Cherche l’étiquette Switch central.',
    }),
    pick({
      say: 'Cette prise ne porte que le VLAN 1. Or Nina est dans le 10, et Léa dans le 20.',
      goal: 'Que faut-il ?',
      among: [['Un câble par VLAN', 'Ça marche, mais il faut trois câbles et six prises. Il y a mieux.'], ['Un lien qui porte plusieurs VLAN', null], ['Remettre tout le monde dans le VLAN 1', 'Ça répare la panne et supprime la protection.']],
      hints: ['Un seul câble relie les deux switchs.', 'Il doit transporter plusieurs réseaux sans les mélanger.', 'Un lien qui porte plusieurs VLAN : un trunk.'],
    }),
    act({
      say: 'Ce lien s’appelle un [trunk]. Chaque paquet y voyage avec le numéro de son VLAN.',
      goal: 'Dans la prise gi0/8 : `switchport mode trunk`.',
      hints: ['Les réglages, puis la prise.', '`configure terminal`, puis `interface gi0/8`.', 'Ensuite, tape `switchport mode trunk`.'],
      solve: () => ['configure terminal', 'interface gi0/8', 'switchport mode trunk'],
      done: (_, w) => { const wrong = sw(w).ports.find((p) => p.id !== UPLINK && p.mode === 'trunk'); return wrong ? `Attention : ${short(wrong)} mène à ${wrong.description || 'un poste'}. Un trunk vers un PC lui ouvrirait tous les VLAN. \`switchport mode access\`` : sw(w).ports[UPLINK - 1]!.mode === 'trunk' ? null : '' },
    }),
    act({
      say: 'Sans consigne, un trunk laisse passer tous les VLAN. On ne garde que les trois utiles.',
      goal: 'Limite-le : `switchport trunk allowed vlan 10,20,30`.',
      hints: ['Toujours dans la prise gi0/8.', 'Des virgules, sans espace.', 'Tape `switchport trunk allowed vlan 10,20,30`.'],
      solve: () => ['switchport trunk allowed vlan 10,20,30'],
      done: (_, w) => {
        const up = sw(w).ports[UPLINK - 1]!
        if (!up.carries) return ''
        const missing = [10, 20, 30].find((v) => !up.carries!.includes(v))
        const extra = up.carries.find((v) => ![10, 20, 30].includes(v))
        return missing ? `Le VLAN ${missing} ne passe plus. Il faut 10, 20 et 30.` : extra ? `Le VLAN ${extra} n’a rien à faire là. Garde 10, 20 et 30.` : null
      },
    }),
    act({
      say: 'Ton poste est dans le VLAN 10, comme Nina, mais derrière le switch central.',
      goal: 'Enregistre, reviens sur ton poste, et envoie un ping à Nina.',
      table: (w) => [['Appareil', 'Adresse'], ['Poste de Nina', ipOf(w, 'nina')]],
      hints: ['`end`, puis `write memory`, puis `exit`.', 'ping et l’adresse de la fiche.', 'Tape `end`, `write memory`, `exit`, puis ping et l’adresse de Nina.'],
      solve: (w) => ['end', 'write memory', 'exit', `ping ${ipOf(w, 'nina')}`],
      done: (a, w) => (!shown(a, ipOf(w, 'nina'), 'packet loss') ? (isSaved(box(w)) ? '' : 'Enregistre d’abord : `end`, puis `write memory`.') : !shown(a, ' 3 received') ? 'Toujours rien : le VLAN 10 ne passe pas sur gi0/8.' : isSaved(box(w)) ? null : 'Elle répond ! Mais rien n’est enregistré : `write memory`, sur le switch.'),
    }),
  ],
  recap: [
    { term: 'access', text: 'un appareil, un VLAN' },
    { term: 'trunk', text: 'entre switchs : plusieurs VLAN, étiquetés 802.1Q' },
    { term: 'allowed vlan', text: 'le strict nécessaire' },
  ],
  practice: 'show interfaces trunk',
  lab,
  demos: [lesson(1541, () => [
    { say: 'Voici un étage où tout marche. Je regarde le lien vers le switch central.', cmd: GO },
    { say: 'Les droits, puis la commande faite pour ça.', cmd: 'enable' },
    { say: 'trunking : ce câble porte plusieurs réseaux. 802.1q est le nom de l’étiquette.', cmd: 'show interfaces trunk', mark: '802.1q' },
    { say: '1-4094 : tous les VLAN passent. Beaucoup trop.', mark: '1-4094', front: 'terminal' },
    { say: 'J’entre dans la prise.', cmd: 'configure terminal' },
    { say: 'La dernière, gi0/8.', cmd: 'interface gi0/8' },
    { say: 'Je ne garde que deux réseaux.', cmd: 'switchport trunk allowed vlan 10,20' },
    { say: 'La liste est courte : un VLAN oublié ici reste bloqué, et c’est voulu.', cmd: 'do show interfaces trunk', mark: '10,20' },
  ], onSwitch(split))],
}

const GUEST = '10.30.0.24'
const lan = (w: World) => ipOf(w, 'serveur').replace(/\d+$/, '0')
const stopped = (w: World) => dice(w)(21, 89)
const guests = (s: Switch, w: World) => {
  split(s)
  s.svis[30] = { ip: '10.30.0.1', mask: '255.255.255.0' }
  s.traffic = [{ from: GUEST, to: ipOf(w, 'serveur'), count: stopped(w) }, { from: GUEST, to: '203.0.113.30', count: 412 }]
}
/** Ce que l'ACL des visiteurs dit de l'entreprise et d'Internet. `undefined` : aucune ligne n'en parle. */
const says = (w: World) => { const acl = sw(w).acls.VISITEURS ?? []; return { office: verdict(acl, GUEST, ipOf(w, 'serveur'))?.action, web: verdict(acl, GUEST, '203.0.113.30')?.action, acl } }

export const wifiVisiteurs: Mission = {
  id: 'wifi-visiteurs',
  title: 'Le Wi-Fi des visiteurs',
  xp: 180,
  build: (seed) => office(seed),
  setup: onSwitch(guests),
  steps: [
    find({
      say: 'Les visiteurs ont leur VLAN, le 30. Mais ce switch sait aussi relier les VLAN entre eux.',
      goal: 'Quelle adresse a-t-il dans le VLAN 30 ? `show running-config`',
      hints: [DESK, 'Descends jusqu’à interface Vlan30.', 'Tape `show running-config` : sous Vlan30, l’adresse commence par 10.30.'],
      solve: () => [GO, 'enable', 'show running-config'],
      value: () => '10.30.0.1',
      wrong: 'Sous interface Vlan30, après ip address.',
    }),
    act({
      say: 'Une [ACL] est une liste de règles, lue de haut en bas. La première qui correspond décide.',
      goal: 'Crée `ip access-list extended VISITEURS`, puis interdis-lui tout le réseau de l’entreprise.',
      table: (w) => [['Réseau', 'Adresse', 'Masque inversé'], ['Entreprise', lan(w), '0.0.0.255']],
      hints: ['Dans les réglages : `configure terminal`, puis `ip access-list extended VISITEURS`.', 'La règle : deny ip any, puis l’adresse et le masque inversé de la fiche.', 'Tape deny ip any, l’adresse du réseau, puis 0.0.0.255.'],
      solve: (w) => ['configure terminal', 'ip access-list extended VISITEURS', `deny ip any ${lan(w)} 0.0.0.255`],
      done: (_, w) => {
        const { office: verdictOffice, acl } = says(w)
        if (acl.some((e) => [e.from[1], e.to[1]].includes('255.255.255.0'))) return 'Masque à l’envers. Ici, 0 veut dire « doit être pareil » : `0.0.0.255`. Efface ta ligne avec `no 10`.'
        return verdictOffice === 'deny' ? null : verdictOffice === 'permit' ? 'Une ligne plus haut laisse déjà tout passer. L’ordre compte : retire-la avec no et son numéro.' : acl.length ? 'Cette règle ne couvre pas le réseau de la fiche. Relis l’adresse.' : ''
      },
    }),
    act({
      say: 'À la fin de chaque ACL, une ligne invisible bloque tout le reste. Internet aussi.',
      goal: 'Après ta règle, laisse passer le reste : `permit ip any any`.',
      hints: ['Tu es encore dans la liste : ajoute une ligne.', 'permit, ip, puis deux fois any : de partout, vers partout.', 'Tape `permit ip any any`.'],
      solve: () => ['permit ip any any'],
      done: (_, w) => { const { office: o, web } = says(w); return o !== 'deny' ? 'Les visiteurs voient de nouveau l’entreprise. La ligne deny doit être la première.' : web === 'permit' ? null : '' },
    }),
    act({
      say: 'Une liste posée nulle part ne filtre rien.',
      goal: 'Pose-la à l’entrée du VLAN 30 : `ip access-group VISITEURS in`.',
      hints: ['Ouvre d’abord l’interface du VLAN 30.', '`interface vlan 30`, puis la commande de la consigne.', 'Tape `interface vlan 30`, puis `ip access-group VISITEURS in`.'],
      solve: () => ['interface vlan 30', 'ip access-group VISITEURS in'],
      done: (_, w) => { const { svis } = sw(w); const other = Object.keys(svis).find((id) => id !== '30' && svis[id]!.acl); return other ? `Posée sur le VLAN ${other} ! Retire-la : \`no ip access-group VISITEURS in\`.` : !svis[30]?.acl ? '' : svis[30].acl === 'VISITEURS' ? null : `Ta liste s’appelle VISITEURS, pas ${svis[30].acl}.` },
    }),
    find({
      say: 'Quelques minutes passent. À côté de chaque règle, le switch compte les paquets.',
      goal: 'Combien de paquets la ligne deny a-t-elle arrêtés ? `do show ip access-lists`',
      hints: ['Le compteur est entre parenthèses.', 'matches veut dire : correspondances.', 'Tape `do show ip access-lists` et lis la ligne deny.'],
      solve: () => ['do show ip access-lists'],
      value: (w) => String(stopped(w)),
      wrong: 'Le nombre entre parenthèses, sur la ligne deny. Pas sur la ligne permit.',
    }),
    pick({
      say: 'Quelqu’un visait donc bien le serveur depuis le Wi-Fi des visiteurs.',
      goal: 'Et si permit ip any any avait été en première ligne ?',
      among: [['Rien de changé : deny gagne toujours', 'Non : la première ligne qui correspond gagne, deny ou permit.'], ['Tout serait passé', null], ['Tout aurait été bloqué', 'permit laisse passer. Et any any, c’est tout le monde.']],
      hints: ['La liste se lit de haut en bas.', 'any any correspond à chaque paquet. La suite est-elle lue ?', 'Non : tout serait passé, deny n’aurait jamais servi.'],
    }),
  ],
  recap: [
    { term: 'ACL', text: 'lue de haut en bas, la première règle décide' },
    { term: 'Fin de liste', text: 'un refus invisible' },
    { term: 'access-group', text: 'une liste ne sert que posée' },
  ],
  practice: 'show ip access-lists',
  lab,
  demos: [lesson(1551, (w) => [
    { say: 'Exemple : la compta ne doit pas joindre la caméra, et rien d’autre ne change.', table: [['Qui', 'Vers', 'Décision'], ['tous', 'caméra', 'non'], ['tous', 'le reste', 'oui']] },
    { say: 'Le switch.', cmd: GO },
    { say: 'Les droits.', cmd: 'enable' },
    { say: 'Les réglages.', cmd: 'configure terminal' },
    { say: 'Je crée une liste et je lui donne un nom.', cmd: 'ip access-list extended COMPTA' },
    { say: 'host : une seule machine. Pour un réseau entier : adresse, puis 0.0.0.255.', cmd: `deny ip any host ${ipOf(w, 'camera')}` },
    { say: 'Le reste passe. Toujours en dernier.', cmd: 'permit ip any any' },
    { say: 'Je relis. 10, puis 20 : c’est l’ordre de lecture.', cmd: 'do show ip access-lists', mark: '10 deny ip any host' },
    { say: 'Reste à la poser sur une interface de VLAN. Sans ça, elle ne filtre rien.', table: [['Commande', 'Rôle'], ['interface vlan 20', 'où'], ['ip access-group COMPTA in', 'quelle liste']] },
  ], onSwitch(split))],
}

const CONF = '/etc/wireguard/wg0.conf'
type Mobile = { name: string; key: string; ip: string }
/** Les portables qui peuvent demander le tunnel. Leurs clés changent d'une partie à l'autre. */
const mobiles = (w: World): Record<'Marc' | 'Nina' | 'Timo' | 'Oda', Mobile> => { const n = dice(w)(0, 999); return Object.fromEntries(['Marc', 'Nina', 'Timo', 'Oda'].map((name, i) => [name, { name, key: wgKey(name + n), ip: `10.8.0.${i + 2}` }])) as Record<'Marc' | 'Nina' | 'Timo' | 'Oda', Mobile> }
const block = ({ name, key, ip }: Mobile) => `\n[Peer]\n# ${name}\nPublicKey = ${key}\nAllowedIPs = ${ip}/32\n`
const vpn = (m: Machine, ...who: Mobile[]) => put(m, CONF, `[Interface]\nAddress = 10.8.0.1/24\nListenPort = 51820\nPrivateKey = (gardée secrète)\n${who.map(block).join('')}`, 'root', 0o600)
const homes = (w: World) => { const [a, b, c] = foes(w); return { nina: b, marc: a, thief: c } }

export const tunnelNina: Mission = {
  id: 'tunnel',
  title: 'Le tunnel de Nina',
  xp: 170,
  server: true,
  build: (seed) => office(seed),
  setup: (m, w) => {
    ready(m, w)
    if (m.device !== 'serveur') return
    const { Marc, Nina } = mobiles(w)
    vpn(m, Marc)
    put(m, '/home/admin/nina.pub', `${Nina.key}\n`)
    rules(m, { action: 'allow', port: '22' }, { action: 'allow', port: '80' })
    m.peers = { [Nina.key]: { from: `${homes(w).nina}:41820`, ago: '9 seconds ago', moved: '1.20 MiB received, 3.41 MiB sent' } }
  },
  steps: [
    pick({
      say: 'Nina travaille de chez elle demain. Elle a besoin du serveur de l’entreprise.',
      goal: 'Comment la faire entrer sans danger ?',
      among: [['Ouvrir le serveur à tout Internet', 'Nina entrerait, les robots aussi.'], ['Un tunnel chiffré jusqu’au bureau', null], ['Lui envoyer les fichiers par mail', 'Des copies partout, et personne ne sait laquelle est la bonne.']],
      hints: ['Seule Nina doit pouvoir entrer.', 'Et personne ne doit lire ce qui passe.', 'Un tunnel chiffré : c’est un VPN.'],
    }),
    find({
      seat: 'serveur',
      say: 'C’est un [VPN]. Ici, WireGuard : comme SSH, chaque appareil y a sa paire de clés.',
      goal: 'Sur le serveur : quelle adresse a l’appareil déjà autorisé ? `sudo wg show`',
      hints: ['Un peer, c’est un appareil autorisé.', 'Lis la ligne allowed ips.', 'Tape `sudo wg show` : l’adresse commence par 10.8.'],
      solve: () => ['sudo wg show'],
      value: () => '10.8.0.2',
      wrong: 'Sous peer, la ligne allowed ips.',
    }),
    act({
      seat: 'serveur',
      say: 'Nina a gardé sa clé privée. Sa clé publique est dans `nina.pub`.',
      goal: 'Dans `/etc/wireguard/wg0.conf`, ajoute un bloc `[Peer]` pour Nina, avec l’adresse 10.8.0.3/32.',
      hints: ['Affiche sa clé avec `cat nina.pub`, et copie-la.', 'Ouvre le fichier : `sudo nano /etc/wireguard/wg0.conf`. Le bloc de Marc sert de modèle.', 'Trois lignes : `[Peer]`, PublicKey = sa clé, AllowedIPs = 10.8.0.3/32. Puis enregistre.'],
      solve: (w) => ['cat nina.pub', `sudo nano ${CONF}`, { path: CONF, edit: (t) => t + block(mobiles(w).Nina) }],
      done: (_, w) => {
        const { Nina, Marc } = mobiles(w)
        const { peers } = tunnel(server(w), readRoot(server(w), CONF)) ?? { peers: [] }
        const mine = peers.find((p) => p.key === Nina.key)
        if (!peers.some((p) => p.key === Marc.key)) return 'Le bloc de Marc a disparu : remets-le, il en a besoin.'
        if (!mine) return peers.length > 1 ? 'Un nouveau bloc, mais ce n’est pas la clé de `nina.pub`. Copie-la en entier.' : ''
        return mine.ips.replace(/\/32$/, '') === '10.8.0.3' ? null : mine.ips.includes('10.8.0.2') ? '10.8.0.2 est déjà à Marc. Donne-lui 10.8.0.3/32.' : 'Il manque la bonne adresse : AllowedIPs = 10.8.0.3/32.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'WireGuard ne lit ce fichier qu’au démarrage, comme SSH.',
      goal: 'Relance le service `wg-quick@wg0`.',
      hints: ['systemctl, comme pour ssh.', 'restart, puis le nom du service.', 'Tape `sudo systemctl restart wg-quick@wg0`.'],
      solve: () => ['sudo systemctl restart wg-quick@wg0'],
      done: (_, w) => (tunnel(server(w))?.peers.some((p) => p.key === mobiles(w).Nina.key) ? null : tunnel(server(w)) ? '' : 'Le VPN est arrêté. Relance-le : `sudo systemctl restart wg-quick@wg0`.'),
    }),
    act({
      seat: 'serveur',
      say: 'Nina essaie : rien. Le pare-feu jette ses paquets. WireGuard écoute sur le port 51820, en UDP.',
      goal: 'Ouvre ce port dans ufw, en UDP seulement.',
      hints: ['La même commande que pour SSH, un autre port.', 'Le protocole s’écrit après une barre : 51820/udp.', 'Tape `sudo ufw allow 51820/udp`.'],
      solve: () => ['sudo ufw allow 51820/udp'],
      done: (_, w) => {
        const m = server(w)
        return udpOpen(m, 51820) ? (allowed(m, '203.0.113.9', 3306) ? 'Le pare-feu laisse tout passer ! Rallume-le, et n’ouvre que ce port.' : null) : rulesOf(m).some((r) => r.port === '51820') ? 'WireGuard parle UDP, pas TCP : 51820/udp.' : ''
      },
    }),
    find({
      seat: 'serveur',
      say: '« Ça marche ! » Le tunnel est ouvert, et le serveur voit d’où elle vient.',
      goal: 'Depuis quelle adresse Internet Nina se connecte-t-elle ?',
      hints: ['La même commande qu’au début.', 'Son bloc a maintenant une ligne endpoint.', 'Tape `sudo wg show` et lis endpoint, sans le port.'],
      solve: () => ['sudo wg show'],
      value: (w) => [homes(w).nina, `${homes(w).nina}:41820`],
      wrong: 'La ligne endpoint : quatre nombres, avant les deux-points.',
    }),
  ],
  recap: [
    { term: 'VPN', text: 'un tunnel chiffré jusqu’au bureau' },
    { term: 'Clé publique', text: 'elle circule ; la privée ne bouge jamais' },
    { term: 'AllowedIPs', text: 'une adresse par appareil, pour savoir qui est qui' },
  ],
  practice: 'sudo apt install wireguard && wg genkey | tee cle | wg pubkey',
  demos: [demo(1561, (w) => {
    const { Oda, Timo } = mobiles(w)
    return [
      { say: 'Chaque appareil fabrique une clé privée, et en tire la clé publique.', cmd: 'wg genkey | wg pubkey' },
      { say: 'Sur ce serveur, Timo a déjà son tunnel. Il est connecté.', cmd: 'sudo wg show', mark: 'latest handshake' },
      { say: 'Oda m’a donné sa clé publique.', cmd: 'cat oda.pub', mark: Oda.key },
      { say: 'J’ajoute son bloc sous celui de Timo : sa clé, et une adresse rien qu’à elle.', cmd: `sudo nano ${CONF}`, edit: { path: CONF, content: `[Interface]\nAddress = 10.8.0.1/24\nListenPort = 51820\nPrivateKey = (gardée secrète)\n${block(Timo)}${block(Oda)}` } },
      { say: 'Le service relit son fichier au redémarrage.', cmd: 'sudo systemctl restart wg-quick@wg0' },
      { say: 'Oda est là. handshake : la dernière poignée de main avec elle.', cmd: 'sudo wg show', mark: Oda.key },
    ]
  }, { seat: 'serveur', setup: (m, w) => {
    ready(m, w)
    if (m.device !== 'serveur') return
    const { Oda, Timo } = mobiles(w)
    vpn(m, Timo)
    put(m, '/home/admin/oda.pub', `${Oda.key}\n`)
    m.peers = Object.fromEntries([Timo, Oda].map((p, i) => [p.key, { from: `198.51.100.${40 + i}:5182${i}`, ago: `${7 + i * 20} seconds ago`, moved: '2.10 MiB received, 5.32 MiB sent' }]))
  } })],
}

const minutes = (w: World) => dice(w)(3, 9)
export const portableVole: Mission = {
  id: 'portable-vole',
  title: 'Le portable volé',
  xp: 160,
  server: true,
  build: (seed) => office(seed),
  setup: (m, w) => {
    ready(m, w)
    if (m.device !== 'serveur') return
    const { Marc, Nina, Timo, Oda } = mobiles(w)
    const from = homes(w)
    vpn(m, Marc, Nina, Timo, Oda)
    m.peers = {
      [Nina.key]: { from: `${from.nina}:41820`, ago: '41 minutes ago', moved: '8.02 MiB received, 21.40 MiB sent' },
      [Timo.key]: { from: `${from.thief}:60112`, ago: `${minutes(w)} minutes ago`, moved: '310.55 KiB received, 1.92 MiB sent' },
    }
    user(m, 'lea', 1001)
    const night = at(9, 58 - minutes(w))
    auth(m, [at(8, 2), entered('admin', ipOf(w, 'poste'), 'publickey')], [night, failed('admin', Timo.ip)], ...[1, 2, 3, 4, 5].map((i): [number, string] => [night + i * 7, failed('lea', Timo.ip)]))
  },
  steps: [
    find({
      seat: 'serveur',
      say: 'Timo s’est fait voler son portable dans le train. Ce portable ouvre le VPN.',
      goal: 'Quelle adresse a-t-il dans le tunnel ? Lis `/etc/wireguard/wg0.conf`.',
      hints: ['Ce fichier appartient à root : sudo.', 'Chaque bloc porte un nom, après le #.', 'Tape `sudo cat /etc/wireguard/wg0.conf` et lis AllowedIPs sous Timo.'],
      solve: () => [`sudo cat ${CONF}`],
      value: (w) => mobiles(w).Timo.ip,
      wrong: (v) => (/^10\.8\.0\.\d$/.test(v) ? 'Celle-là est à quelqu’un d’autre. Repère # Timo.' : 'Sous # Timo, la ligne AllowedIPs.'),
    }),
    find({
      seat: 'serveur',
      say: 'Le voleur a-t-il déjà essayé ? Le serveur note la dernière poignée de main.',
      goal: 'Depuis combien de minutes date celle du portable de Timo ? `sudo wg show`',
      hints: ['Retrouve son bloc grâce à son adresse.', 'La ligne latest handshake.', 'Tape `sudo wg show` : sous son adresse, lis le nombre de minutes.'],
      solve: () => ['sudo wg show'],
      value: (w) => [`${minutes(w)} minutes`, String(minutes(w))],
      wrong: 'Le bloc avec l’adresse de Timo, puis latest handshake.',
    }),
    act({
      seat: 'serveur',
      say: 'Quelques minutes : quelqu’un s’en sert en ce moment. Ferme-lui la porte.',
      goal: 'Retire le bloc de Timo du fichier, puis relance `wg-quick@wg0`.',
      hints: ['Le bloc entier : de `[Peer]` jusqu’à AllowedIPs, et lui seul.', '`sudo nano /etc/wireguard/wg0.conf`, puis systemctl restart.', 'Efface ses quatre lignes, enregistre, puis `sudo systemctl restart wg-quick@wg0`.'],
      solve: (w) => [`sudo nano ${CONF}`, { path: CONF, edit: (t) => t.replace(block(mobiles(w).Timo), '') }, 'sudo systemctl restart wg-quick@wg0'],
      done: (_, w) => {
        const m = server(w)
        const all = Object.values(mobiles(w))
        const file = tunnel(m, readRoot(m, CONF))?.peers ?? []
        const lost = all.find((x) => x.name !== 'Timo' && !file.some((p) => p.key === x.key))
        if (lost) return `Tu as aussi retiré ${lost.name}, qui en a besoin. Remets son bloc.`
        const out = (peers: { key: string }[]) => !peers.some((p) => p.key === mobiles(w).Timo.key)
        return !out(file) ? '' : !tunnel(m) ? 'Le VPN est arrêté pour tout le monde. Relance-le avec restart.' : out(tunnel(m)!.peers) ? null : 'Le fichier est bon. Mais le VPN tourne encore avec l’ancien : relance-le.'
      },
    }),
    find({
      seat: 'serveur',
      say: 'Il est dehors. Mais qu’a-t-il tenté pendant ces minutes ? Son adresse du tunnel le trahit.',
      goal: 'Dans `/var/log/auth.log`, quel compte a-t-il essayé cinq fois ?',
      hints: ['Cherche son adresse 10.8 avec grep.', 'Failed password for, puis le nom.', 'Tape `sudo grep 10.8.0 /var/log/auth.log` : un nom revient presque à chaque ligne.'],
      solve: (w) => [`sudo grep ${mobiles(w).Timo.ip} ${AUTH}`],
      value: () => 'lea',
      wrong: (v) => (v === 'admin' ? 'admin, une seule fois. Un autre nom revient bien plus.' : 'Le nom juste après Failed password for.'),
    }),
    pick({
      say: 'Aucun essai n’a réussi. Reste une question : les fichiers, sur le disque du portable.',
      goal: 'Quelle protection aurait mis Timo à l’abri ?',
      among: [['Un mot de passe de session', 'Le voleur sort le disque et le lit sur un autre PC.'], ['Un disque chiffré', null], ['Un antivirus', 'Il arrête des programmes, pas un voleur.']],
      hints: ['Le voleur a l’appareil entre les mains.', 'Même démonté, le disque doit rester illisible.', 'Le disque chiffré : BitLocker sous Windows, LUKS sous Linux.'],
    }),
  ],
  recap: [
    { term: 'Un appareil, une clé', text: 'on en retire une sans gêner les autres' },
    { term: 'Révoquer', text: 'd’abord fermer, ensuite enquêter' },
    { term: 'Disque chiffré', text: 'le vol reste un vol, pas une fuite' },
  ],
  practice: 'lsblk -f | grep crypto_LUKS',
  demos: [demo(1571, (w) => {
    const { Marc, Oda } = mobiles(w)
    return [
      { say: 'Oda a changé de portable. Je retire l’ancien. D’abord, qui est autorisé ?', cmd: `sudo cat ${CONF}`, mark: '# Oda' },
      { say: 'handshake : la dernière fois que cet appareil s’est présenté.', cmd: 'sudo wg show', mark: '3 hours ago' },
      { say: 'J’efface son bloc, et rien d’autre.', cmd: `sudo nano ${CONF}`, edit: { path: CONF, content: `[Interface]\nAddress = 10.8.0.1/24\nListenPort = 51820\nPrivateKey = (gardée secrète)\n${block(Marc)}` } },
      { say: 'Tant que le service n’a pas relu le fichier, l’ancien reste accepté.', cmd: 'sudo wg show', mark: Oda.key },
      { say: 'Je le relance.', cmd: 'sudo systemctl restart wg-quick@wg0' },
      { say: 'Il ne reste que Marc. L’ancien portable frappe à une porte fermée.', cmd: 'sudo wg show', mark: Marc.key },
    ]
  }, { seat: 'serveur', setup: (m, w) => {
    ready(m, w)
    if (m.device !== 'serveur') return
    const { Marc, Oda } = mobiles(w)
    vpn(m, Marc, Oda)
    m.peers = { [Oda.key]: { from: '198.51.100.41:51821', ago: '3 hours ago', moved: '2.10 MiB received, 5.32 MiB sent' } }
  } })],
}

const PORTAL = '/var/log/portail.log'
const rings = (w: World) => dice(w)(12, 19)
type Entry = [time: number, user: string, ip: string, password: 'ok' | 'faux', code: string]
const portal = (m: Machine, entries: Entry[]) => put(m, PORTAL, entries.toSorted(([a], [b]) => a - b).map(([t, name, ip, password, code]) => `Jan 12 ${clock(t)} portail: user=${name} ip=${ip} motdepasse=${password} code=${code}\n`).join(''))
const LEAKED = 'Facture-2024!'
export const secondFacteur: Mission = {
  id: 'second-facteur',
  title: 'Le code en plus',
  xp: 150,
  server: true,
  build: (seed) => office(seed),
  setup: (m, w) => {
    ready(m, w)
    if (m.device !== 'serveur') return
    const [a, b, c] = foes(w)
    user(m, 'lea', 1001)
    setPassword(m, 'lea', LEAKED)
    portal(m, [
      [at(7, 48), 'marc', c, 'ok', 'accepte'], [at(7, 52), 'nina', c, 'ok', 'accepte'], [at(8, 5), 'lea', c, 'ok', 'accepte'], [at(8, 31), 'oda', c, 'faux', 'aucun'], [at(8, 31, 20), 'oda', c, 'ok', 'accepte'],
      [at(2, 12), 'lea', a, 'ok', 'refuse'], [at(2, 13), 'lea', a, 'ok', 'refuse'], ...['marc', 'nina', 'oda'].map((name, i): Entry => [at(2, 20, i * 9), name, a, 'faux', 'aucun']),
      ...Array.from({ length: rings(w) }, (_, i): Entry => [at(3, 10 + i, 7), 'timo', b, 'ok', 'attente']),
    ])
  },
  steps: [
    pick({
      say: 'Un mot de passe se vole. Un [second facteur] demande une preuve d’une autre sorte.',
      goal: 'Lequel est un vrai double facteur ?',
      among: [['Deux mots de passe différents', 'Deux choses que tu sais : un faux site les vole ensemble.'], ['Mot de passe et date de naissance', 'La date de naissance est sur les réseaux sociaux.'], ['Mot de passe et code du téléphone', null]],
      hints: ['Une chose que tu sais, une chose que tu as.', 'Lequel demande d’avoir un objet en main ?', 'Le code du téléphone : le voleur n’a pas ton téléphone.'],
    }),
    find({
      seat: 'serveur',
      say: 'Le portail de l’entreprise note chaque connexion : le mot de passe, puis le code.',
      goal: 'Quel compte a donné un code refusé ? Cherche `code=refuse` dans `/var/log/portail.log`.',
      hints: ['grep, le texte, puis le fichier.', 'Le compte est après user=.', 'Tape `grep code=refuse /var/log/portail.log`.'],
      solve: () => [`grep code=refuse ${PORTAL}`],
      value: () => 'lea',
      wrong: 'Une seule personne a code=refuse. Son nom suit user=.',
    }),
    act({
      seat: 'serveur',
      say: 'Mot de passe juste, code refusé : le second facteur l’a sauvée. Mais son mot de passe est connu.',
      goal: 'Change le mot de passe de `lea`.',
      hints: ['La commande qui change un mot de passe, avec sudo.', 'sudo passwd, puis le compte.', 'Tape `sudo passwd lea`, puis deux fois un nouveau mot de passe.'],
      solve: () => ['sudo passwd lea', 'Ancre-Verte-318', 'Ancre-Verte-318'],
      done: (_, w) => (knows(server(w), 'lea', LEAKED) ? '' : null),
    }),
    find({
      seat: 'serveur',
      say: 'Cette nuit, le téléphone de Timo a sonné sans arrêt : « Est-ce bien toi ? »',
      goal: 'Combien de demandes a-t-il reçues ? Compte ses lignes `code=attente`.',
      hints: ['grep -c compte les lignes trouvées.', 'Le mot à compter : code=attente.', 'Tape `grep -c code=attente /var/log/portail.log`.'],
      solve: () => [`grep -c code=attente ${PORTAL}`],
      value: (w) => String(rings(w)),
      wrong: 'Compte les lignes code=attente, avec grep -c.',
    }),
    pick({
      say: 'L’attaquant a son mot de passe. Il espère un oui, donné pour avoir la paix.',
      goal: 'Que doit faire Timo ?',
      among: [['Accepter une fois, pour que ça s’arrête', 'C’est exactement ce que l’attaquant attend : il serait entré.'], ['Refuser, et prévenir la sécurité', null], ['Éteindre son téléphone', 'Le bruit s’arrête, mais le mot de passe volé marche toujours.']],
      hints: ['Une demande que tu n’as pas faite n’est jamais normale.', 'Dire non ne suffit pas : son mot de passe est volé.', 'Refuser, prévenir, puis changer le mot de passe.'],
    }),
  ],
  recap: [
    { term: 'Second facteur', text: 'savoir + avoir, en anglais MFA' },
    { term: 'Code refusé', text: 'mot de passe juste = mot de passe volé' },
    { term: 'Demande surprise', text: 'toujours non, puis prévenir' },
  ],
  practice: 'sudo apt install libpam-google-authenticator',
  demos: [demo(1581, () => [
    { say: 'Le journal du portail. Mot de passe ok, puis code accepté : une entrée normale.', cmd: `head -n 2 ${PORTAL}`, mark: 'motdepasse=ok code=accepte' },
    { say: 'Ici, mot de passe faux. Le portail n’a même pas demandé de code.', cmd: `grep faux ${PORTAL}`, mark: 'code=aucun' },
    { say: 'Attente : le téléphone a sonné, personne n’a répondu.', cmd: `grep code=attente ${PORTAL}`, mark: 'user=oda' },
    { say: 'Oda dormait. Elle n’a rien demandé : quelqu’un d’autre a tapé son mot de passe.', table: [['Mot de passe', 'Code', 'Ce que ça dit'], ['ok', 'accepte', 'entrée normale'], ['faux', 'aucun', 'essai au hasard'], ['ok', 'refuse ou attente', 'mot de passe volé']] },
  ], { seat: 'serveur', setup: (m, w) => {
    ready(m, w)
    if (m.device === 'serveur') portal(m, [[at(7, 40), 'marc', '203.0.113.40', 'ok', 'accepte'], [at(7, 44), 'timo', '203.0.113.40', 'ok', 'accepte'], [at(8, 2), 'nina', '203.0.113.40', 'faux', 'aucun'], [at(23, 10), 'oda', '198.51.100.77', 'ok', 'attente'], [at(23, 11), 'oda', '198.51.100.77', 'ok', 'attente']])
  } })],
}

/** Ce qu'un attaquant branché à l'étage peut encore faire. null : tout est cloisonné. */
function loose(w: World): string | null {
  const s = sw(w)
  const wrong = cut(w)
  const m = server(w)
  const { Marc, Timo } = mobiles(w)
  if (wrong) return oops(wrong)
  if (live(room(w))) return 'Mon boîtier est toujours branché en salle de réunion. J’écoute.'
  if (wired(s, 'lea', 'timo')) return 'J’ai piégé le PC de Timo. Celui de Léa est dans le même VLAN : la paie est à moi.'
  if (plug(w, 'lea').vlan !== 20 || plug(w, 'lea').mode !== 'access') return 'Léa n’est pas dans le VLAN 20, en mode access : elle ne joint plus ses factures.'
  if (plug(w, 'borne').vlan !== 30) return 'Je suis sur le Wi-Fi des visiteurs, et je vois les postes de l’étage.'
  const up = s.ports[UPLINK - 1]!
  if (up.mode !== 'trunk' || [10, 20, 30].some((v) => !carries(up, v))) return 'Tu es à l’abri, mais l’étage aussi est coupé : gi0/8 doit porter 10, 20 et 30.'
  if (!up.carries || up.carries.some((v) => ![10, 20, 30].includes(v))) return 'Le trunk gi0/8 laisse passer des VLAN dont personne ne se sert. Merci.'
  if (inTunnel(m).some((p) => p.key === Timo.key)) return 'Le portable volé de Timo ouvre toujours ton VPN.'
  if (!tunnel(m)?.peers.some((p) => p.key === Marc.key)) return 'Le voleur est dehors, mais Marc aussi : son tunnel ne marche plus.'
  if (!isSaved(box(w))) return 'J’attends une coupure de courant : tes réglages du switch ne sont pas enregistrés.'
  return null
}
export const grandCloisonnement: Mission = {
  id: 'grand-cloisonnement',
  title: 'Le grand cloisonnement',
  boss: true,
  xp: 280,
  server: true,
  build: (seed) => office(seed),
  setup: (m, w) => {
    onSwitch((s, world) => {
      split(s)
      Object.assign(portOf(s, 'lea')!, { vlan: 10 })
      Object.assign(portOf(s, 'borne')!, { vlan: 10 })
      Object.assign(s.ports[5]!, { mac: probe(world), description: ROOM })
    })(m, w)
    if (m.device !== 'serveur') return
    const { Marc, Timo } = mobiles(w)
    vpn(m, Marc, Timo)
    m.peers = { [Marc.key]: { from: `${homes(w).marc}:41820`, ago: '2 minutes ago', moved: '4.77 MiB received, 9.03 MiB sent' }, [Timo.key]: { from: `${homes(w).thief}:60112`, ago: '1 hour ago', moved: '92.41 KiB received, 310.00 KiB sent' } }
  },
  steps: [
    {
      say: 'Défi. Demain, un auditeur jouera l’attaquant à l’étage. Tout ce que tu as appris y passe.',
      goal: 'Suis la fiche, sur le switch et sur le serveur. Chaque oubli coûte 5 XP.',
      table: () => [['Point à vérifier', 'Attendu'], ['Salle reunion', 'prise éteinte'], ['Léa', 'VLAN 20'], ['Borne Wi-Fi', 'VLAN 30'], ['Trunk gi0/8', '10, 20 et 30 seulement'], ['VPN', 'sans le portable volé de Timo']],
      hints: [
        'Le switch d’abord : prises, VLAN, trunk. Le serveur ensuite : `/etc/wireguard/wg0.conf`.',
        '`shutdown`, `switchport access vlan 20`, `switchport trunk allowed vlan 10,20,30`, puis `write memory`.',
        'Sur le serveur, efface le bloc de Timo, puis `sudo systemctl restart wg-quick@wg0`.',
      ],
      expects: 'disk',
      action: 'Lancer l’audit',
      miss: 5,
      check: (a, w) => (a.kind === 'disk' ? loose(w) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: (w) => [
        GO, 'enable', 'configure terminal', 'interface gi0/6', 'shutdown', `interface ${short(plug(w, 'lea'))}`, 'switchport access vlan 20', `interface ${short(plug(w, 'borne'))}`, 'switchport access vlan 30',
        'interface gi0/8', 'switchport trunk allowed vlan 10,20,30', 'end', 'write memory', 'exit', 'ssh admin@serveur.quai9.lan', `sudo nano ${CONF}`, { path: CONF, edit: (t) => t.replace(block(mobiles(w).Timo), '') }, `sudo systemctl restart ${WG}`, 'exit',
      ],
    },
    find({
      say: 'L’auditeur rend sa feuille presque blanche. Il a quand même une question.',
      goal: 'Combien de VLAN utiles passent sur le trunk ?',
      hints: ['Tu viens de les choisir.', 'Le quai, la compta, les visiteurs.', 'Trois : 10, 20 et 30.'],
      value: () => ['3', '10,20,30', '10, 20 et 30'],
      wrong: 'Compte ceux que tu as autorisés sur gi0/8.',
    }),
    pick({
      say: 'La direction demande à quoi tout cela a servi, en une phrase.',
      goal: 'Que réponds-tu ?',
      among: [['Plus aucune attaque n’est possible', 'Personne ne peut promettre ça.'], ['Un poste piégé n’atteint plus toute l’entreprise', null], ['Le réseau va plus vite', 'Un peu, peut-être. Ce n’était pas le but.']],
      hints: ['Un intrus finira par entrer quelque part.', 'Que voit-il, une fois dans un VLAN ?', 'Seulement ce VLAN : il n’atteint plus toute l’entreprise.'],
    }),
  ],
  recap: [
    { term: 'Segmenter', text: 'une brèche reste dans son compartiment' },
    { term: 'Prises et clés', text: 'chaque accès a un propriétaire connu' },
    { term: 'Enregistrer', text: 'un réglage perdu ne protège personne' },
  ],
  practice: 'show running-config',
  lab,
  demos: [lesson(1591, (w) => [
    { say: 'Avant un audit, je relis tout, dans le même ordre. Voici un étage sain.', cmd: GO },
    { say: 'Les droits.', cmd: 'enable' },
    { say: 'Chaque VLAN a ses prises, et personne n’est au mauvais endroit.', cmd: 'show vlan brief', mark: 'COMPTA' },
    { say: 'Les prises libres sont éteintes : disabled.', cmd: 'show interfaces status', mark: 'disabled' },
    { say: 'Le trunk ne porte que les réseaux utiles.', cmd: 'show interfaces trunk', mark: '10,20,30' },
    { say: 'Et ce qui est enregistré ? Je relis la version qui survivra à une panne.', cmd: 'show startup-config', mark: 'switchport trunk allowed vlan 10,20,30' },
    { say: `Léa est sur ${short(plug(w, 'lea'))}. Chez toi, les numéros changent : lis les étiquettes.`, cmd: 'show mac address-table', mark: dotted(plug(w, 'lea').mac!) },
  ], onSwitch((s) => { split(s); s.ports[5]!.off = s.ports[6]!.off = true; s.ports[UPLINK - 1]!.carries = [10, 20, 30] }))],
}

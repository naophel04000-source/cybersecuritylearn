import type { Mission, World } from '../engine/mission'
import { deviceById } from '../engine/network'
import { request } from '../engine/http'
import { readRoot } from '../engine/host'
import { act, demo, example, find, has, pick, put, shown } from './level'
import { ipOf, office, SELF } from './office'

const DOCS = '/home/tech/Documents'
const RESOLV = '/etc/resolv.conf'
const HOSTS = '/etc/hosts'
const gateway = (w: World) => ipOf(w, 'router')
const on = (w: World, last: number) => ipOf(w, SELF).replace(/\d+$/, String(last))

/** Le poste n'a pas encore reçu d'adresse : il s'en est inventé une, comme un vrai. */
function orphan(w: World): World {
  const nic = deviceById(w.net, SELF).nics[0]!
  const last = nic.ip.split('.')[3]
  w.net.dhcp = { ip: nic.ip, server: gateway(w), gateway: gateway(w) }
  Object.assign(nic, { ip: `169.254.${last}.77`, prefix: 16 })
  delete deviceById(w.net, SELF).gateway
  return w
}

export const terminal: Mission = {
  id: 'terminal',
  title: 'Tes mains dans le terminal',
  xp: 80,
  build: (seed) => office(seed),
  steps: [
    act({
      say: 'Pas de souris sur nos serveurs : tout se fait au clavier. Entraîne-toi sur ton poste.',
      goal: 'Tape `pwd` pour savoir dans quel [dossier] tu es.',
      hints: ['Trois lettres, puis la touche Entrée.', 'pwd veut dire : print working directory.', 'Tape `pwd`.'],
      solve: () => ['pwd'],
      done: (a) => (shown(a, '/home/tech') ? null : ''),
    }),
    act({
      say: '/home/tech, c’est ton dossier personnel. Voyons ce qu’il contient.',
      goal: 'Liste son contenu, puis entre dans `Documents`.',
      hints: ['`ls` liste, `cd` change de dossier.', 'Après cd, mets un espace, puis le nom du dossier.', 'Tape `ls`, puis `cd Documents`.'],
      solve: () => ['ls', 'cd Documents'],
      done: (a) => (a.machine.cwd === DOCS ? null : ''),
    }),
    find({
      say: 'La touche Tab complète les noms à ta place. Écris cat mat, puis appuie sur Tab.',
      goal: 'Dans `materiel.csv`, à quel lieu est rangée la caméra ?',
      hints: ['`cat` affiche le contenu d’un fichier.', 'Trouve la ligne qui commence par camera.', 'Tape `cat materiel.csv` : le lieu est le dernier mot, quai.'],
      solve: () => ['cat materiel.csv'],
      value: () => 'quai',
      wrong: 'Pas ce lieu. Lis la ligne camera : nom, type, puis lieu.',
    }),
    act({
      say: '`>` envoie le résultat dans un fichier au lieu de l’écran.',
      goal: 'Crée un fichier `vu.txt` qui contient le mot ok.',
      hints: ['`echo` répète ce que tu écris derrière.', 'Écris echo, le mot, puis `>` et le nom du fichier.', 'Tape `echo ok > vu.txt`.'],
      solve: () => ['echo ok > vu.txt'],
      done: (a) => {
        const path = [`${a.machine.cwd}/vu.txt`, `${DOCS}/vu.txt`].find((p) => has(a.machine, p))
        if (!path) return ''
        return /\bok\b/i.test(readRoot(a.machine, path)) ? null : 'Le fichier existe, mais il ne contient pas ok.'
      },
    }),
  ],
  recap: [
    { term: 'ls, cd', text: 'voir un dossier, y entrer' },
    { term: 'cat', text: 'lire un fichier' },
    { term: 'Tab', text: 'complète les noms' },
  ],
  practice: 'cd ~ && ls -la',
  demos: [demo(1101, () => [
    { say: 'Le texte avant le `$` s’appelle l’invite. Il dit qui je suis, sur quelle machine, et où.', cmd: 'pwd', mark: '/home/tech' },
    { say: '`ls` liste ce qu’il y a ici : des fichiers et des dossiers.', cmd: 'ls', mark: 'notes.txt' },
    { say: '`cat` affiche un fichier. Je lis mes notes.', cmd: 'cat notes.txt', mark: 'Pense-bête' },
    { say: 'J’entre dans un dossier avec `cd`. L’invite change : elle affiche où je suis.', cmd: 'cd Images' },
    { say: '`..` désigne le dossier du dessus. Je remonte.', cmd: 'cd ..' },
    { say: '`>` range le résultat dans un fichier. Rien ne s’affiche : c’est normal.', cmd: 'echo bonjour > salut.txt' },
    { say: 'Je vérifie toujours. À toi.', cmd: 'cat salut.txt', mark: 'bonjour', table: [['Je veux', 'Je tape'], ['voir ce dossier', 'ls'], ['entrer', 'cd <dossier>'], ['lire', 'cat <fichier>'], ['écrire', 'echo <mot> > <fichier>']] },
  ])],
}

export const sousReseau: Mission = {
  id: 'sous-reseau',
  title: 'Couper le réseau en morceaux',
  xp: 110,
  build: (seed) => office(seed),
  steps: [
    find({
      say: 'On veut séparer les invités du reste. Il faut découper le réseau.',
      goal: 'Combien d’appareils tiennent dans ton réseau actuel, en /24 ? `ipcalc` le calcule.',
      hints: ['Donne à ipcalc ton adresse, suivie de /24.', 'La réponse est sur la ligne Hosts/Net.', 'Tape `ipcalc 192.168.1.0/24` : il y en a 254, quel que soit le réseau.'],
      solve: (w) => [`ipcalc ${ipOf(w, SELF)}/24`],
      value: () => '254',
      wrong: (v) => (v === '256' ? 'Presque. Deux adresses sont réservées : la première et la dernière.' : 'Lis la ligne Hosts/Net donnée par ipcalc.'),
    }),
    find({
      say: 'Plus le nombre après / est grand, plus le [sous-réseau] est petit.',
      goal: 'Et en /26, combien d’appareils par morceau ?',
      hints: ['Même commande, avec /26.', 'Chaque +1 après le / divise la taille par deux.', 'Tape `ipcalc 192.168.1.0/26` : il en reste 62.'],
      solve: (w) => [`ipcalc ${ipOf(w, SELF)}/26`],
      value: () => '62',
      wrong: (v) => (v === '64' ? 'Presque : enlève la première et la dernière, réservées.' : 'Lis la ligne Hosts/Net, avec /26 cette fois.'),
    }),
    pick({
      say: 'Voici deux appareils, tous les deux en /26.',
      goal: 'Peuvent-ils se parler sans passer par le [router] ?',
      table: (w) => [['Appareil', 'Adresse'], ['Accueil', `${on(w, 20)}/26`], ['Borne invités', `${on(w, 130)}/26`]],
      among: [['Oui, même réseau', 'Lance ipcalc sur chaque adresse : compare les lignes Network.'], ['Non, deux réseaux', null]],
      hints: ['Calcule le réseau de chaque adresse.', 'Compare les lignes Network et Broadcast.', 'Le premier finit à .63, le second commence à .128 : deux réseaux.'],
    }),
    find({
      say: 'La dernière adresse d’un réseau parle à tout le monde : c’est le [broadcast].',
      goal: 'Quel est le broadcast du réseau de la borne invités ?',
      table: (w) => [['Appareil', 'Adresse'], ['Borne invités', `${on(w, 130)}/26`]],
      hints: ['Lance ipcalc sur l’adresse de la fiche.', 'Lis la ligne Broadcast.', 'Elle finit par .191.'],
      solve: (w) => [`ipcalc ${on(w, 130)}/26`],
      value: (w) => on(w, 191),
      wrong: 'Lance ipcalc sur l’adresse de la borne, puis lis la ligne Broadcast.',
    }),
  ],
  recap: [
    { term: '/24', text: '254 appareils' },
    { term: '/26', text: 'quatre morceaux de 62' },
    { term: 'Intérêt', text: 'séparer ceux qui n’ont rien à se dire' },
  ],
  practice: 'sudo apt install ipcalc && ipcalc 192.168.1.20/26',
  demos: [demo(1102, () => [
    { say: 'Une adresse a deux parties : le réseau, puis l’appareil. Le nombre après / dit où couper.', cmd: 'ipcalc 10.0.5.20/24' },
    { say: 'Tous les appareils de 10.0.5.1 à 10.0.5.254 sont voisins. Ils se parlent directement.', mark: '10.0.5.254' },
    { say: 'Avec /25, je coupe ce réseau en deux moitiés.', cmd: 'ipcalc 10.0.5.20/25', mark: '10.0.5.127' },
    { say: 'L’adresse .200 tombe dans l’autre moitié. Regarde la ligne Network.', cmd: 'ipcalc 10.0.5.200/25', mark: '10.0.5.128/25' },
    { say: 'Deux lignes Network différentes : deux réseaux. Pour se parler, il faut un [router]. À toi.', table: [['Taille', 'Appareils'], ['/24', '254'], ['/25', '126 × 2']], front: 'terminal' },
  ])],
}

export const sansAdresse: Mission = {
  id: 'sans-adresse',
  title: 'Le poste sans adresse',
  xp: 110,
  build: (seed, step) => (step < 3 ? orphan(office(seed)) : office(seed)),
  steps: [
    find({
      say: 'Ton poste vient de redémarrer. Il n’a plus de réseau.',
      goal: 'Quelle adresse porte-t-il maintenant ?',
      hints: ['Tu connais la commande : c’était la première.', 'Regarde eth0, après inet.', 'Tape `ip a`, puis recopie l’adresse qui commence par 169.254.'],
      solve: () => ['ip a'],
      value: (w) => ipOf(w, SELF),
      wrong: (v) => (v.startsWith('127.') ? 'Ça, c’est lo. Regarde eth0.' : 'Recopie l’adresse de eth0, sans ce qui suit le /.'),
    }),
    pick({
      say: '169.254 : le poste s’est inventé cette adresse, faute de mieux.',
      goal: 'Qui aurait dû lui en donner une ?',
      among: [['Le DNS', 'Le DNS traduit des noms en adresses. Il n’en distribue pas.'], ['Le DHCP', null], ['Le switch', 'Le switch transporte. Il ne distribue rien.']],
      hints: ['Tu l’as croisé avec l’imprimante.', 'C’est le service qui distribue les adresses.', 'C’est le DHCP.'],
    }),
    act({
      say: 'Le poste peut redemander une adresse au [DHCP].',
      goal: 'Lance `sudo dhclient -v` et regarde l’échange.',
      hints: ['sudo donne les droits d’administrateur.', '-v affiche les messages échangés.', 'Tape `sudo dhclient -v`.'],
      solve: () => ['sudo dhclient -v'],
      done: (a) => (shown(a, 'DHCPACK') ? null : ''),
    }),
    pick({
      say: 'Quatre messages : DISCOVER, OFFER, REQUEST, ACK.',
      goal: 'Pourquoi le premier part vers 255.255.255.255 ?',
      among: [['C’est l’adresse du router', 'Non : le router a une adresse normale.'], ['Pour parler à tout le réseau', null], ['Pour sortir sur Internet', 'Non : ce message ne quitte pas ton réseau.']],
      hints: ['Le poste ne connaît encore personne.', 'C’est une adresse de [broadcast].', 'Il crie à tout le monde : qui peut me donner une adresse ?'],
    }),
    act({
      say: 'Ton poste a de nouveau une adresse et une [passerelle].',
      goal: 'Vérifie : envoie un ping à ta passerelle.',
      hints: ['`ip route` donne son adresse.', 'Elle est après via.', 'Recopie après ping l’adresse affichée sous « Router » sur le plan.'],
      solve: (w) => [`ping ${gateway(w)}`],
      done: (a, w) => (shown(a, '3 received') && shown(a, gateway(w)) ? null : ''),
    }),
  ],
  recap: [
    { term: '169.254', text: 'aucun DHCP n’a répondu' },
    { term: 'DHCP', text: 'donne adresse, passerelle et DNS' },
    { term: 'Échange', text: 'Discover, Offer, Request, Ack' },
  ],
  practice: 'ip a && networkctl status',
  demos: [demo(1103, (w) => [
    { say: 'Une adresse qui commence par 169.254 est un signal : personne n’a répondu à ce poste.', cmd: 'ip a', mark: '169.254' },
    { say: 'Sans [passerelle] non plus. Ce poste est seul au monde.', cmd: 'ip route', mark: '169.254.0.0/16' },
    { say: 'Je teste une sortie : rien ne part.', cmd: `ping ${ipOf(w, 'phare')}`, mark: '0 received' },
    { say: 'Il faut redemander une adresse. `man` explique une commande que je ne connais pas.', cmd: 'man dhclient' },
    { say: 'À toi. Observe les quatre messages échangés.', table: [['Message', 'Traduction'], ['DISCOVER', 'qui distribue ?'], ['OFFER', 'prends celle-ci'], ['REQUEST', 'je la veux'], ['ACK', 'elle est à toi']], front: 'terminal' },
  ], { build: () => orphan(example(1103)) })],
}

const BAD_DNS = '10.0.0.53'
const badDns = (m: Parameters<NonNullable<Mission['setup']>>[0]) => {
  if (m.device === 'poste') put(m, RESOLV, `nameserver ${BAD_DNS}\nsearch quai9.lan\n`, 'root')
}
export const nomPerdu: Mission = {
  id: 'nom-perdu',
  title: 'Le site qui a perdu son nom',
  xp: 120,
  build: (seed) => office(seed),
  setup: badDns,
  steps: [
    act({
      who: 'Timo',
      say: 'La météo du port ne s’ouvre plus. Sur mon téléphone, elle marche !',
      goal: 'Demande la page avec `curl http://meteo.example` et lis l’erreur.',
      hints: ['curl est un navigateur sans image.', 'L’erreur parle du nom, pas du site.', 'Tape `curl http://meteo.example`.'],
      solve: () => ['curl http://meteo.example'],
      // Réparé avant même l'essai : la page s'affiche, et la suite reste à comprendre.
      done: (a) => (shown(a, 'Could not resolve host') || (a.cmd.includes('meteo.example') && shown(a, '<h1>')) ? null : ''),
    }),
    act({
      say: 'Impossible de traduire ce nom. Le réseau, lui, marche-t-il ?',
      goal: 'Envoie un ping à 203.0.113.20, l’adresse du site.',
      hints: ['Teste l’adresse directement, sans le nom.', 'Trois paquets reçus : le chemin est bon.', 'Tape `ping 203.0.113.20`.'],
      solve: () => ['ping 203.0.113.20'],
      done: (a) => (shown(a, '203.0.113.20', '3 received') ? null : ''),
    }),
    find({
      say: 'L’adresse répond, le nom non : c’est le [DNS]. Le fichier `/etc/resolv.conf` dit lequel utiliser.',
      goal: 'Quel serveur DNS ton poste interroge-t-il ?',
      hints: ['Affiche ce fichier avec cat.', 'L’adresse suit le mot nameserver.', 'Tape `cat /etc/resolv.conf` : c’est 10.0.0.53.'],
      solve: () => [`cat ${RESOLV}`],
      value: () => BAD_DNS,
      wrong: 'Recopie l’adresse qui suit nameserver.',
    }),
    act({
      say: 'Ce serveur n’existe plus. Ici, c’est le router qui répond aux questions DNS.',
      goal: 'Remplace-le par l’adresse du router, avec `sudo nano /etc/resolv.conf`.',
      hints: ['L’adresse du router est sur le plan.', 'Change seulement l’adresse après nameserver, puis enregistre.', 'La ligne devient : nameserver, un espace, puis l’adresse du router.'],
      solve: (w) => [`sudo nano ${RESOLV}`, { path: RESOLV, edit: (t) => t.replace(BAD_DNS, gateway(w)) }],
      done: (a, w) => {
        const asked = readRoot(a.machine, RESOLV).match(/^\s*nameserver\s+(\S+)/m)?.[1]
        if (asked === gateway(w) || asked === '127.0.0.53') return null
        return a.cmd || asked === BAD_DNS ? '' : asked ? `${asked} n’est pas le router. Son adresse est sur le plan.` : 'Il manque la ligne : nameserver, un espace, puis l’adresse du router.'
      },
    }),
    find({
      say: 'Vérifions. `nslookup` pose une question au DNS.',
      goal: 'Quelle adresse donne-t-il pour wiki.example ?',
      hints: ['Tape nslookup, un espace, puis le nom.', 'La réponse est sur la dernière ligne, après Address.', 'Tape `nslookup wiki.example` : c’est 203.0.113.30.'],
      solve: () => ['nslookup wiki.example'],
      value: () => '203.0.113.30',
      wrong: (v) => (v.startsWith('127.') ? 'Ça, c’est le serveur DNS. Lis la dernière ligne.' : 'Lis la dernière ligne, après Address.'),
    }),
  ],
  recap: [
    { term: 'DNS', text: 'traduit un nom en adresse' },
    { term: 'Test', text: 'l’adresse répond, pas le nom ? C’est le DNS' },
    { term: 'resolv.conf', text: 'dit à qui demander' },
  ],
  practice: 'cat /etc/resolv.conf && nslookup example.com',
  demos: [demo(1104, (w) => [
    { say: 'Les machines ne connaissent que des adresses. Le [DNS] est leur annuaire.', cmd: 'nslookup intranet.quai9.lan', mark: `Address: ${ipOf(w, 'serveur')}`, spot: 'serveur' },
    { say: 'Un nom inconnu donne NXDOMAIN : l’annuaire a répondu, mais ce nom n’existe pas.', cmd: 'nslookup intranat.quai9.lan', mark: 'NXDOMAIN' },
    { say: 'Le poste lit ce fichier pour savoir à qui demander.', cmd: `cat ${RESOLV}`, mark: 'nameserver 127.0.0.53' },
    { say: 'Pour modifier un fichier système, il faut `sudo`. L’éditeur s’appelle nano.', cmd: 'sudo nano /etc/hostname', edit: { path: '/etc/hostname' } },
    { say: 'Ctrl+O enregistre, Ctrl+X ferme. À toi : teste l’adresse, puis le nom.', table: [['Je teste', 'Si ça échoue'], ['ping <adresse>', 'le réseau'], ['nslookup <nom>', 'le DNS']], front: 'terminal' },
  ])],
}

export const uneAdresse: Mission = {
  id: 'une-adresse',
  title: 'Une adresse pour tout le bureau',
  xp: 110,
  build: (seed) => office(seed),
  steps: [
    find({
      say: 'Un site étranger dit nous avoir vus. Mais quelle adresse voit-il ?',
      goal: 'Demande-la : `curl http://monip.example`. Que répond-il ?',
      hints: ['Ce site renvoie l’adresse de celui qui l’appelle.', 'La réponse tient en une ligne.', 'Tape `curl http://monip.example` : c’est 203.0.113.2.'],
      solve: () => ['curl http://monip.example'],
      value: () => '203.0.113.2',
      wrong: 'Recopie l’adresse affichée par curl.',
    }),
    pick({
      say: 'Compare avec l’adresse de ton poste.',
      goal: 'À qui appartient l’adresse vue par le site ? Ouvre http://router.quai9.lan',
      among: [['À mon poste', 'Tape ip a : ton poste a une autre adresse.'], ['Au serveur', 'Son adresse est sur le plan : elle commence par 192.168.'], ['Au router, côté Internet', null]],
      hints: ['Le navigateur est dans la barre du bas.', 'La page du router liste ses trois cartes réseau.', 'C’est eth2, la carte du router côté Internet.'],
    }),
    pick({
      say: 'Le router remplace ton adresse par la sienne : c’est le [NAT].',
      goal: 'La réponse revient au router. Comment sait-il que c’est pour toi ?',
      among: [['Il l’envoie à tout le monde', 'Trop bavard : chacun lirait les pages des autres.'], ['Il a noté qui a demandé quoi', null], ['Le site connaît ton adresse', 'Non : il n’a vu que celle du router.']],
      hints: ['Le router a vu partir ta demande.', 'Il garde une liste des demandes en cours.', 'Il a noté ton adresse et le [port] utilisé.'],
    }),
    pick({
      say: 'Les adresses 192.168, 10 et 172.16 à 172.31 sont privées. Elles ne circulent pas sur Internet.',
      goal: 'Un inconnu, sur Internet, peut-il appeler ton poste directement ?',
      among: [['Oui, avec mon adresse', 'Des millions de réseaux utilisent la même adresse privée. Laquelle choisir ?'], ['Non, il ne voit que le router', null]],
      hints: ['Que voit-il de ton réseau ?', 'Seulement l’adresse du router.', 'Non. Ce n’est pas un pare-feu, mais ça cache tes postes.'],
    }),
  ],
  recap: [
    { term: 'NAT', text: 'tout le bureau sort avec une adresse' },
    { term: 'Privée', text: '192.168, 10, 172.16 à 172.31' },
    { term: 'Publique', text: 'celle que le monde voit' },
  ],
  practice: 'ip a && curl https://ifconfig.me',
  demos: [demo(1105, (w) => [
    { say: 'Mon adresse commence par 192.168 : elle est privée. Le bureau d’à côté peut avoir la même.', cmd: 'ip a', mark: ipOf(w, SELF), spot: 'poste' },
    { say: 'Le router a trois cartes : une par réseau, chacune avec son adresse.', visit: 'http://router.quai9.lan/', mark: '203.0.113.2/24' },
    { say: 'Quand je sors, mon paquet traverse le router. Il y change d’adresse de départ.', cmd: `ping ${ipOf(w, 'phare')}`, spot: 'router', table: [['Départ', 'Avant', 'Après'], ['IP', ipOf(w, SELF), '203.0.113.2']] },
    { say: 'À toi. Demande à un site quelle adresse il voit.', table: [['Adresse', 'Qui la voit'], ['privée', 'mon réseau'], ['publique', 'Internet']], front: 'terminal' },
  ])],
}

export const codesWeb: Mission = {
  id: 'codes-web',
  title: 'Ce que répond un site',
  xp: 110,
  build: (seed) => office(seed),
  steps: [
    find({
      say: 'Chaque réponse d’un site commence par un code. `curl -I` ne montre que l’en-tête.',
      goal: 'Quel code renvoie `curl -I http://intranet.quai9.lan` ?',
      hints: ['Lis la première ligne.', 'Trois chiffres, après HTTP/1.1.', 'C’est 200 : tout va bien.'],
      solve: () => ['curl -I http://intranet.quai9.lan'],
      value: () => ['200', '200 OK'],
      wrong: 'Trois chiffres, sur la première ligne, après HTTP/1.1.',
    }),
    find({
      say: '200 : voici la page. Essaie maintenant une page interdite.',
      goal: 'Quel code renvoie la page `/paie` du même site ?',
      hints: ['Ajoute /paie à la fin de l’adresse.', 'Même commande, avec -I.', 'Tape `curl -I http://intranet.quai9.lan/paie` : c’est 403.'],
      solve: () => ['curl -I http://intranet.quai9.lan/paie'],
      value: () => ['403', '403 Forbidden'],
      wrong: (v) => (v === '404' ? '404 veut dire introuvable. Vérifie l’adresse : /paie, tout en minuscules.' : 'Lis la première ligne de la réponse.'),
    }),
    find({
      say: '403 : la page existe, mais pas pour toi. Une autre page a déménagé.',
      goal: 'Vers quelle page `/contacts` t’envoie-t-elle ?',
      hints: ['Le code sera 302 : va voir ailleurs.', 'La nouvelle adresse est sur la ligne Location.', 'Tape `curl -I http://intranet.quai9.lan/contacts` : elle mène à /annuaire.'],
      solve: () => ['curl -I http://intranet.quai9.lan/contacts'],
      value: () => ['/annuaire', 'annuaire', 'http://intranet.quai9.lan/annuaire', 'intranet.quai9.lan/annuaire'],
      wrong: 'Cherche la ligne Location.',
    }),
    pick({
      say: 'La page `/stock` renvoie 500. Regarde-la dans le navigateur.',
      goal: 'Qui doit réparer ?',
      among: [['Moi : ma demande est mauvaise', 'Ça, ce serait un code 4xx, comme 404.'], ['Le responsable du site', null], ['Personne : la page est interdite', 'Ça, ce serait 403.']],
      hints: ['4xx : erreur du visiteur. 5xx : erreur du serveur.', '500 commence par 5.', 'Le serveur a planté : c’est à son responsable de réparer.'],
    }),
  ],
  recap: [
    { term: '2xx, 3xx', text: 'voici la page, ou va voir là' },
    { term: '4xx', text: 'la demande est refusée ou fausse' },
    { term: '5xx', text: 'le serveur a planté' },
  ],
  practice: 'curl -I https://example.com',
  demos: [demo(1106, () => [
    { say: 'J’ouvre une page du wiki. Le navigateur cache la conversation avec le site.', visit: 'http://wiki.example/' },
    { say: '`curl -I` montre le début de la réponse, sans la page.', cmd: 'curl -I http://wiki.example', mark: '200 OK' },
    { say: 'La ligne Server dit quel programme répond. Un attaquant la lit aussi.', mark: 'Server: nginx/1.24.0' },
    { say: 'Je demande une page qui n’existe pas : 404, introuvable.', cmd: 'curl -I http://wiki.example/rien', mark: '404 Not Found' },
    { say: 'Le premier chiffre suffit souvent. À toi.', table: [['Code', 'Ça veut dire'], ['2xx', 'voici'], ['3xx', 'va voir ailleurs'], ['4xx', 'ta demande est refusée'], ['5xx', 'le serveur a planté']], front: 'terminal' },
  ])],
}

const TICKETS = `${DOCS}/tickets`
const SUBJECTS = ['écran noir', 'souris en panne', 'mot de passe oublié', 'imprimante bloquée', 'réseau lent', 'badge refusé']
/** Trente tickets : assez pour qu'on ne les lise pas un par un. Le mot de passe oublié revient 8 fois, les autres sujets 5 fois au plus. */
function tickets(m: Parameters<NonNullable<Mission['setup']>>[0]) {
  if (m.device !== 'poste') return
  for (let i = 1; i <= 30; i++) put(m, `${TICKETS}/ticket-${String(i).padStart(2, '0')}.txt`, `Service : ${['quai', 'accueil', 'compta'][i % 3]}\nSujet : ${i === 17 ? 'grue 2, clé USB trouvée au sol' : SUBJECTS[i % 7 ? i % 6 : 2]}\nÉtat : ${i % 4 ? 'fermé' : 'ouvert'}\n`, 'tech')
  put(m, `${TICKETS}/2025/mars/export.old`, 'ancien export\n', 'tech')
}
export const fouille: Mission = {
  id: 'fouille',
  title: 'Trente tickets, une minute',
  xp: 120,
  build: (seed) => office(seed),
  setup: tickets,
  steps: [
    find({
      say: 'Trente tickets dorment dans `Documents/tickets`. L’un parle d’une clé USB.',
      goal: 'Quel fichier contient le mot USB ? `grep -r` fouille tout un dossier.',
      hints: ['Écris grep -r, le mot, puis le dossier.', 'Le nom du fichier est au début de la ligne trouvée.', 'Tape `grep -r USB Documents/tickets` : c’est ticket-17.txt.'],
      solve: () => ['grep -r USB Documents/tickets'],
      value: () => ['ticket-17.txt', 'ticket-17', 'Documents/tickets/ticket-17.txt', '17'],
      wrong: 'Le nom du fichier est au début de la ligne trouvée par grep.',
    }),
    find({
      say: 'Une clé trouvée par terre : ne la branche jamais. Maintenant, compte.',
      goal: 'Combien de tickets sont encore ouverts ? Ajoute `| wc -l` pour compter les lignes.',
      hints: ['Cherche le mot ouvert, comme tu as cherché USB.', '`|` envoie le résultat à la commande suivante.', 'Tape `grep -r ouvert Documents/tickets | wc -l` : il y en a 7.'],
      solve: () => ['grep -r ouvert Documents/tickets | wc -l'],
      value: () => '7',
      wrong: 'Cherche le mot ouvert, puis compte les lignes avec wc -l.',
    }),
    find({
      say: '`sort | uniq -c` regroupe les lignes identiques et les compte.',
      goal: 'Quel sujet revient le plus souvent ? Avec `grep -rh`, les noms de fichiers disparaissent.',
      hints: ['Cherche Sujet dans tous les tickets.', 'Trie, regroupe, puis trie par nombre : sort -n.', 'Tape `grep -rh Sujet Documents/tickets | sort | uniq -c | sort -n` et lis la dernière ligne.'],
      solve: () => ['grep -rh Sujet Documents/tickets | sort | uniq -c | sort -n'],
      value: () => ['mot de passe oublié', 'mot de passe oublie', 'Sujet : mot de passe oublié', 'mot de passe'],
      wrong: 'Lis la ligne avec le plus grand nombre.',
    }),
    find({
      say: 'Reste un vieux fichier perdu dans les sous-dossiers. Son nom finit par `.old`.',
      goal: 'Dans quel mois est-il rangé ? `find` cherche par nom.',
      hints: ['Écris find, le dossier, puis -name et le motif.', '`*` remplace n’importe quel texte. Garde les guillemets.', 'Tape `find Documents -name "*.old"` : il est dans mars.'],
      solve: () => ['find Documents -name "*.old"'],
      value: () => ['mars', '2025/mars'],
      wrong: 'Le mois est un nom de dossier, dans le chemin trouvé.',
    }),
  ],
  recap: [
    { term: 'grep -r', text: 'cherche dans le contenu' },
    { term: 'find', text: 'cherche dans les noms' },
    { term: 'sort | uniq -c', text: 'regroupe et compte' },
  ],
  practice: 'grep -r root /etc 2>/dev/null | wc -l',
  demos: [demo(1107, () => [
    { say: 'Lire trente fichiers un par un ? Non. `grep` cherche un mot à ma place.', cmd: 'grep badge Documents/tickets/ticket-01.txt Documents/tickets/ticket-05.txt Documents/tickets/ticket-11.txt' },
    { say: 'Avec `-r`, il fouille tout le dossier. À gauche, le fichier. À droite, la ligne.', cmd: 'grep -r badge Documents/tickets', mark: 'badge refusé' },
    { say: '`|` branche deux commandes : la sortie de l’une entre dans l’autre. `wc -l` compte les lignes.', cmd: 'grep -r fermé Documents/tickets | wc -l', mark: '23' },
    { say: 'Je veux des groupes : je trie, puis `uniq -c` compte les lignes identiques.', cmd: 'grep -rh Service Documents/tickets | sort | uniq -c', mark: '10 Service : quai' },
    { say: '`find` cherche un nom de fichier, pas son contenu. À toi.', cmd: 'find Documents -name "mat*"', mark: 'materiel.csv', table: [['Je cherche', 'Je tape'], ['un mot', 'grep -r <mot> <dossier>'], ['un nom', 'find <dossier> -name "<motif>"']] },
  ], { setup: tickets })],
}

const TRAP = '203.0.113.99'
export const panneGenerale: Mission = {
  id: 'panne-generale',
  title: 'Panne générale',
  boss: true,
  xp: 200,
  build: (seed, step) => (step ? office(seed) : orphan(office(seed))),
  setup: (m) => {
    if (m.device !== 'poste') return
    badDns(m)
    put(m, HOSTS, `${readRoot(m, HOSTS)}${TRAP} wiki.example\n`, 'root')
  },
  steps: [
    act({
      say: 'Défi. Ce matin, ton poste n’ouvre plus rien. Trois causes se cachent.',
      goal: 'Remets-le en route : `curl http://wiki.example` doit afficher la page.',
      hints: [
        'Avance dans l’ordre : une adresse, puis le DNS, puis le nom lui-même.',
        'Regarde `ip a`, puis `/etc/resolv.conf`, puis `/etc/hosts`, lu avant le DNS.',
        '`sudo dhclient -v`, remets le router dans resolv.conf, puis efface la ligne wiki.example de /etc/hosts.',
      ],
      solve: (w) => [
        'sudo dhclient -v',
        `sudo nano ${RESOLV}`,
        { path: RESOLV, edit: (t) => t.replace(BAD_DNS, gateway(w)) },
        `sudo nano ${HOSTS}`,
        { path: HOSTS, edit: (t) => t.replace(`${TRAP} wiki.example\n`, '') },
        'curl http://wiki.example',
      ],
      done: (a, w) => {
        if (!/\bcurl\b.*wiki\.example/.test(a.cmd)) return ''
        const page = request(w.net, SELF, 'http://wiki.example')
        if (page.status === 200) return null
        if (!deviceById(w.net, SELF).gateway) return 'Ton poste n’a pas de vraie adresse. Commence par là.'
        return page.error === 'dns' ? 'Le réseau marche, mais le nom ne se traduit pas.' : 'Le nom se traduit, mais vers la mauvaise adresse. Qui répond avant le DNS ?'
      },
    }),
    pick({
      say: 'Bravo, tout est reparti ! Un collègue aura la même panne demain.',
      goal: 'Dans quel ordre doit-il chercher ?',
      among: [['Le site, le DNS, l’adresse', 'Sans adresse, tester un site ne t’apprend rien.'], ['L’adresse, le DNS, le site', null], ['Peu importe', 'Chaque étape repose sur la précédente.']],
      hints: ['Chaque étape a besoin de la précédente.', 'Que faut-il avant de parler au DNS ?', 'Une adresse d’abord, puis le DNS, puis le site.'],
    }),
  ],
  recap: [
    { term: 'Méthode', text: 'de bas en haut : adresse, DNS, site' },
    { term: '/etc/hosts', text: 'passe avant le DNS' },
    { term: 'Preuve', text: 'on vérifie après chaque réparation' },
  ],
  practice: 'cat /etc/hosts && ip route',
  demos: [demo(1108, () => [
    { say: 'Dernier outil avant le défi. `/etc/hosts` est un annuaire privé : le poste le lit avant le DNS.', cmd: 'cat /etc/hosts', mark: 'localhost' },
    { say: 'Quelqu’un y a mis la météo, avec une fausse adresse. Les deux annuaires se contredisent.', mark: '203.0.113.77 meteo.example' },
    { say: 'Le DNS donne la vraie adresse.', cmd: 'nslookup meteo.example', mark: 'Address: 203.0.113.20' },
    { say: 'Mais le poste écoute son fichier d’abord, et part au mauvais endroit.', cmd: 'ping meteo.example', mark: '203.0.113.77' },
    { say: 'À toi. Une cause à la fois, et je vérifie après chaque geste.', table: [['Dans l’ordre', 'Je regarde'], ['une adresse ?', 'ip a'], ['le DNS ?', '/etc/resolv.conf'], ['un piège ?', '/etc/hosts']], front: 'terminal' },
  ], { setup: (m) => { if (m.device === 'poste') put(m, HOSTS, `${readRoot(m, HOSTS)}203.0.113.77 meteo.example\n`, 'root') } })],
}

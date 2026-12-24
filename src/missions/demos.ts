import type { World } from '../engine/mission'
import { deviceById } from '../engine/network'
import { dir, file, get } from '../engine/shell/files'
import type { Machine } from '../engine/machine'
import { CANTINE, FILE, HALF, home, LEAKY, SAFE, search } from '../sites/cantine'
import type { Beat, Demo } from './demo'
import { ipOf, macOf, office, SELF } from './office'

/** Même entreprise, autres adresses : l'exemple montre la méthode, jamais la réponse de la mission. */
function example(seed: number): World {
  const w = office(seed)
  deviceById(w.net, SELF).name = 'Poste d’Inès'
  return w
}
const near = (w: World, last: number) => ipOf(w, SELF).replace(/\d+$/, String(last))
const gateway = (w: World) => ipOf(w, 'router')

/** Le boîtier de l'exemple se fait passer pour le serveur, pas pour le router comme dans la mission. */
function spoofed(): World {
  const w = example(5005)
  const [ip, mac] = [near(w, 222), '02:be:ef:12:34:56']
  w.net.devices.push({ id: 'intrus', name: 'Boîtier', gateway: ipOf(w, 'serveur'), nics: [{ dev: 'eth0', ip, prefix: 24, mac, lan: 'bureau' }] })
  deviceById(w.net, SELF).arp = [{ ip: gateway(w), mac: macOf(w, 'router') }, { ip: ipOf(w, 'serveur'), mac }, { ip, mac }]
  return w
}

const CLUES = {
  domaine: { id: 'domaine', text: 'regate-port.example' },
  date: { id: 'date', text: 'samedi à 10 h' },
}
const POST = { key: 'ancre.example/', title: 'À la une' }
const WHOIS = { key: '$ whois regate-port.example', title: 'whois regate-port.example' }

/** Dépose les fichiers de la cantine sur le serveur de l'exemple. */
function cantine(m: Machine) {
  if (m.device !== 'serveur') return
  const www = get(m, 'root', '/var/www')
  if (www.type === 'dir') www.entries.cantine = dir({ 'menu.php': file(LEAKY, 'admin'), essais: dir({ 'vieux-menu.sql': file('-- Ancienne copie du menu\n', 'admin') }, 'admin') }, 'admin')
}
const LOGS = '/var/log/nginx/access.log'
const TRICK = "' OR 1=1 -- "

export const DEMOS: Record<string, Demo[]> = {
  'premier-jour': [{
    step: 0,
    build: () => example(1001),
    beats: (w) => [
      { say: 'Regarde-moi faire, puis ce sera à toi. `ip a` affiche les cartes réseau de mon poste.', cmd: 'ip a', hidden: ['poste', 'router'] },
      { say: 'lo, c’est le poste qui se parle à lui-même. Je l’ignore toujours.', mark: 'inet 127.0.0.1/8', hidden: ['poste', 'router'] },
      { say: 'Voici eth0, ma vraie carte. Après « inet », on lit [l’adresse] de mon poste. Je la note.', mark: ipOf(w, SELF), spot: 'poste', hidden: ['router'] },
      { say: '/24 veut dire : les trois premiers nombres désignent le réseau. Je compare donc ces trois-là.', mark: `${ipOf(w, SELF)}/24`, hidden: ['router'], table: [['Adresse', 'Sur mon réseau ?'], [near(w, 7), 'oui'], [near(w, 7).replace(/\.(\d+)\.7$/, (_, n) => `.${Number(n) + 1}.7`), 'non']] },
      { say: 'Pour joindre un autre réseau, il me faut une sortie : la [passerelle]. `ip route` donne son adresse.', cmd: 'ip route', hidden: ['router'] },
      { say: '« default » : tout le reste. « via » : en passant par cette adresse, celle du [router].', mark: `default via ${gateway(w)}`, spot: 'router' },
      { say: '`ping` demande : tu es là ? Trois paquets envoyés, trois reçus : cette machine répond.', cmd: `ping ${ipOf(w, 'phare')}`, mark: '3 packets transmitted, 3 received', spot: 'phare' },
      { say: 'À toi. Tu auras d’autres adresses, mais les mêmes commandes.', table: [['Je cherche', 'Je tape'], ['mon adresse', 'ip a'], ['ma sortie', 'ip route'], ['si ça répond', 'ping <adresse>']] },
    ],
  }],

  imprimante: [{
    step: 0,
    build: () => example(2002),
    beats: (w) => [
      { say: 'Le serveur répond-il ? Trois envoyés, trois reçus : oui.', cmd: `ping ${ipOf(w, 'serveur')}`, mark: '3 received', spot: 'serveur' },
      { say: 'Personne ne porte cette adresse. Zéro reçu : voilà à quoi ressemble un échec.', cmd: `ping ${near(w, 240)}`, mark: '0 received' },
      { say: 'Avant d’envoyer, mon poste demande : quelle [adresse MAC] porte cette IP ? `ip neigh` montre les réponses.', cmd: 'ip neigh' },
      { say: 'REACHABLE : le serveur a répondu. Après « lladdr », on lit sa MAC.', mark: `lladdr ${macOf(w, 'serveur')} REACHABLE`, spot: 'serveur' },
      { say: 'FAILED : personne n’a répondu. Aucun appareil allumé ne porte cette adresse.', mark: `${near(w, 240)} dev eth0 FAILED` },
      { say: 'Ça marche aussi à l’envers. J’ai lu cette étiquette sur un appareil : je cherche sa MAC.', table: [['Étiquette', 'Adresse MAC'], ['Serveur', macOf(w, 'serveur')]], mark: macOf(w, 'serveur') },
      { say: 'La même ligne commence par son IP. L’étiquette m’a donc donné l’adresse.', mark: `${ipOf(w, 'serveur')} dev eth0 lladdr ${macOf(w, 'serveur')}`, spot: 'serveur' },
      { say: 'À toi. Pour lire une étiquette, lève-toi et clique sur l’appareil.', table: [['Je lis', 'Ça veut dire'], ['0 received', 'rien ne revient'], ['REACHABLE', 'cette IP a une MAC'], ['FAILED', 'personne n’a répondu']] },
    ],
  }],

  'autre-cote': [{
    step: 0,
    build: () => example(3003),
    beats: (w) => [
      { say: 'J’envoie un paquet au serveur. Il est sur mon réseau.', cmd: `ping ${ipOf(w, 'serveur')}`, mark: '3 received', spot: 'serveur' },
      { say: 'Un paquet porte deux adresses d’arrivée : une IP et une MAC. À qui est cette MAC ?', table: [['Mon paquet', 'Au départ'], ['IP arrivée', ipOf(w, 'serveur')], ['MAC arrivée', macOf(w, 'serveur')]] },
      { say: 'Je cherche la MAC dans ma [table ARP]. Sa ligne donne une IP, et le plan dit qui la porte.', cmd: 'ip neigh', mark: `${ipOf(w, 'serveur')} dev eth0 lladdr ${macOf(w, 'serveur')}`, spot: 'serveur' },
      { say: 'Même réseau : la MAC d’arrivée est celle du destinataire. Maintenant, je vise Internet.', cmd: `ping ${ipOf(w, 'phare')}`, mark: '3 received', spot: 'phare' },
      { say: 'Internet n’est pas dans la table. Mon poste ne connaît que les MAC de son réseau.', cmd: 'ip neigh' },
      { say: 'Une ligne est apparue : la [passerelle]. Mon poste lui confie tout ce qui sort.', mark: `${gateway(w)} dev eth0 lladdr ${macOf(w, 'router')}`, spot: 'router', table: [['Mon paquet', 'Au départ'], ['IP arrivée', ipOf(w, 'phare')], ['MAC arrivée', macOf(w, 'router')]] },
      { say: 'À toi. L’IP dit où finir, la MAC dit à qui donner le paquet maintenant.', table: [['Destination', 'MAC d’arrivée'], ['sur mon réseau', 'la sienne'], ['ailleurs', 'celle de ma passerelle']] },
    ],
  }],

  mails: [{
    step: 0,
    build: () => example(4004),
    beats: (w) => [
      { say: 'Une machine rend plusieurs services. Chaque service écoute sur son [port] : le web, c’est le 80.', table: [['Service', 'Port'], ['Site web', '80'], ['Accès à distance', '22']] },
      { say: '`nc -zv`, l’adresse, puis le port. « succeeded » : le port 80 est ouvert, le site écoute.', cmd: `nc -zv ${ipOf(w, 'serveur')} 80`, mark: 'succeeded', spot: 'serveur' },
      { say: '« refused » : la machine est bien là, mais aucun service n’écoute sur le port 21.', cmd: `nc -zv ${ipOf(w, 'serveur')} 21`, mark: 'Connection refused', spot: 'serveur' },
      { say: 'Le ping, lui, ne dit rien des services. Il répond même quand un port est fermé.', cmd: `ping ${ipOf(w, 'serveur')}`, mark: '3 received', spot: 'serveur' },
      { say: 'Pour les mails, trois services se partagent le travail.', table: [['Service', 'Ce qu’il fait'], ['SMTP', 'envoie les mails'], ['POP3', 'les télécharge sur un appareil'], ['IMAP', 'les laisse sur le serveur']], front: 'terminal' },
      { say: 'À toi. La machine d’abord, le port ensuite.', table: [['Je teste', 'Je tape'], ['la machine', 'ping <adresse>'], ['un service', 'nc -zv <adresse> <port>']] },
    ],
  }],

  intrus: [{
    step: 0,
    build: spoofed,
    beats: (w) => [
      { say: 'J’envoie un paquet au serveur. Suis-le : il passe d’abord par ce boîtier. Ce n’est pas normal.', cmd: `ping ${ipOf(w, 'serveur')}`, spot: 'intrus' },
      { say: 'Je lis la vraie MAC sur l’étiquette du serveur. Une étiquette ne ment pas.', table: [['Étiquette', 'IP', 'MAC'], ['Serveur', ipOf(w, 'serveur'), macOf(w, 'serveur')]], spot: 'serveur' },
      { say: 'Dans ma [table ARP], l’IP du serveur mène à une autre MAC. Mon poste a été trompé.', cmd: 'ip neigh', mark: `${ipOf(w, 'serveur')} dev eth0 lladdr ${macOf(w, 'intrus')}`, table: [['Étiquette', 'IP', 'MAC'], ['Serveur', ipOf(w, 'serveur'), macOf(w, 'serveur')]] },
      { say: 'La même MAC apparaît sur une autre ligne. Cette ligne donne l’IP du menteur.', mark: `${ipOf(w, 'intrus')} dev eth0 lladdr ${macOf(w, 'intrus')}`, spot: 'intrus' },
      { say: 'C’est l’[ARP spoofing]. Je débranche le coupable, jamais sa victime.', spot: 'intrus', table: [['Rôle', 'Qui'], ['victime', 'le serveur'], ['coupable', 'le boîtier']] },
      { say: 'À toi. Dans ta mission, un autre appareil est visé.', table: [['Dans l’ordre', 'Je regarde'], ['le trajet', 'ping, puis le plan'], ['la vraie MAC', 'l’étiquette'], ['la MAC apprise', 'ip neigh']] },
    ],
  }],

  'enquete-mail': [{
    step: 0,
    board: {
      head: [['De', ['concours@', CLUES.domaine]], ['À', ['accueil@quai9.example']]],
      body: [['La régate part ', CLUES.date, '.'], ['Clique vite pour gagner ta place\u00a0!']],
    },
    build: () => {
      const w = example(6006)
      w.net.whois!['regate-port.example'] = { age: 3, owner: 'masqué' }
      return w
    },
    beats: (): Beat[] => [
      { say: 'Autre mail douteux. Je me demande : qui savait que la régate part samedi à 10 h ?', front: 'board' },
      { say: 'Je cherche un seul mot à la fois. Ici, « régate ».', visit: 'http://phare.example/', fill: 'régate' },
      { say: 'Un résultat, sur Ancre, un réseau social. Je l’ouvre.', visit: 'http://phare.example/recherche?q=régate', mark: 'À la une' },
      { say: 'Le voilà, écrit en public. N’importe qui pouvait le lire.', visit: 'http://ancre.example/', mark: 'départ samedi à 10 h' },
      { say: 'Je clique sur « Épingler », puis sur la fiche, puis sur le détail. Un fil les relie.', front: 'board', pins: { cards: [POST], links: { date: POST.key } } },
      { say: 'Reste le [domaine]. `whois` dit depuis quand il existe : 3 jours. Un vrai organisateur ne date pas d’hier.', cmd: 'whois regate-port.example', mark: '3 jours' },
      { say: 'J’épingle aussi la commande, et je la relie. Chaque détail a sa preuve.', front: 'board', pins: { cards: [POST, WHOIS], links: { date: POST.key, domaine: WHOIS.key } } },
      { say: 'Attention : Phare ne lit pas les images. « 7 h 10 » n’est écrit que dans ce dessin.', visit: 'http://meteo.example/', front: 'browser' },
      { say: 'À toi. Un nom complet ne mène à rien ? Essaie le prénom seul, puis suis les liens.', front: 'board', table: [['Je veux savoir', 'Je regarde'], ['qui en parle', 'Phare, un seul mot'], ['l’âge d’un domaine', 'whois <domaine>'], ['le reste', 'les liens et les photos']] },
    ],
  }],

  'porte-b': [
    {
      step: 0,
      build: () => example(7007),
      beats: () => [
        { say: 'Je m’entraîne sur le site de la cantine. D’abord, je m’en sers normalement.', visit: home, fill: 'soupe' },
        { say: 'La requête, c’est la question posée à la base de données. Mon mot y arrive entre deux apostrophes.', visit: search('soupe'), mark: "'soupe'" },
        { say: 'Et si je tape une apostrophe ? Elle ferme le texte trop tôt.', visit: home, fill: "'" },
        { say: 'La requête est cassée. Le site ne protège donc pas ce que je tape : c’est la faille.', visit: search("'"), mark: 'Erreur SQL' },
        { say: 'Je ferme le texte, puis j’ajoute une condition toujours vraie. `--` fait ignorer la suite.', visit: home, fill: TRICK, table: [['Je tape', 'Effet'], ["'", 'ferme le texte'], ['OR 1=1', 'toujours vrai'], ['--', 'ignore la suite']] },
        { say: 'Tout sort, même le plat caché. C’est une [injection SQL].', visit: search(TRICK), mark: 'homard du patron' },
        { say: '`/robots.txt` dit aux moteurs de recherche quoi ignorer. Il trahit parfois un dossier oublié.', visit: { url: `http://${CANTINE}/robots.txt`, html: '<pre>User-agent: *\nDisallow: /essais/</pre>' }, mark: '/essais/' },
        { say: 'À toi. Il y aura deux champs : commence par le premier. Chaque page demandée fait du bruit.', table: [['Dans l’ordre', 'Je fais'], ['1', 'un essai normal'], ['2', 'une apostrophe'], ['3', 'une condition toujours vraie']] },
      ],
    },
    {
      step: 1,
      seat: 'serveur',
      build: () => example(7117),
      beats: (w) => [
        { say: 'Le serveur note chaque page demandée dans un fichier. `cat` l’affiche en entier.', cmd: `cat ${LOGS}` },
        { say: 'Je cherche les pages introuvables. `grep` ne garde que les lignes qui contiennent 404.', cmd: `grep 404 ${LOGS}` },
        { say: '`|` passe ce résultat à une autre commande. `head -3` garde les trois premières lignes.', cmd: `grep 404 ${LOGS} | head -3` },
        { say: 'Une ligne commence par l’adresse du visiteur.', mark: '198.51.100.23' },
        { say: 'Puis la page demandée, et la réponse du serveur.', mark: 'HTTP/1.1" 404', table: [['Code', 'Réponse'], ['200', 'voici la page'], ['302', 'va voir une autre page'], ['401', 'refusé'], ['404', 'introuvable']] },
        { say: 'Je peux aussi filtrer par adresse : voici tout ce que mon poste a demandé.', cmd: `grep ${ipOf(w, SELF)} ${LOGS}`, mark: ipOf(w, SELF) },
        { say: 'À toi. Quand une entrée réussit, le site t’envoie aussitôt vers une autre page.', table: [['Je veux', 'Je tape'], ['un mot', 'grep <mot> <fichier>'], ['3 lignes', 'grep <mot> <fichier> | head -3']] },
      ],
    },
    {
      step: 2,
      seat: 'serveur',
      build: () => example(7227),
      setup: cantine,
      beats: () => [
        { say: 'Je corrige la cantine. Dans son code, `$plat` est collé dans la requête : voilà la faille.', cmd: `cat ${FILE}`, mark: "'$plat'" },
        { say: 'J’ouvre le fichier avec `nano`.', cmd: `nano ${FILE}`, edit: { path: FILE } },
        { say: '`prepare` remplace `query`. Un `?` garde la place du texte : j’enlève aussi les deux apostrophes.', edit: { path: FILE, content: HALF }, table: [['Avant', 'Après'], ['query(', 'prepare('], ["'$plat'", '?']] },
        { say: 'J’ajoute une ligne : `execute` envoie la variable à part. Elle ne peut plus changer la requête.', edit: { path: FILE, content: SAFE }, table: [['J’ajoute', ''], ['une variable', '$req->execute([$plat]);'], ['deux variables', '$req->execute([$un, $deux]);']] },
        { say: 'Ctrl+O enregistre, Ctrl+X ferme. Je relis : aucune variable dans la requête.', cmd: `cat ${FILE}`, mark: 'WHERE plat = ? AND' },
        { say: 'Je rejoue l’attaque. La base cherche un plat qui porterait ce nom bizarre : rien.', visit: search(TRICK, true), mark: 'Aucun plat de ce nom.' },
        { say: 'Et l’usage normal marche encore. Une bonne correction ne casse rien.', visit: search('soupe', true), mark: 'soupe' },
        { say: 'À toi. Ta requête contient deux variables : deux `?`, dans le même ordre que `execute`.', table: [['Je remplace', 'Par'], ['query', 'prepare'], ["'$variable'", '?'], ['puis j’ajoute', 'execute([…])']] },
      ],
    },
    {
      step: 3,
      seat: 'serveur',
      build: () => example(7337),
      setup: cantine,
      beats: () => [
        { say: '`ls -R` liste un dossier et tout ce qu’il contient. Ce vieux fichier n’a rien à faire là.', cmd: 'ls -R /var/www/cantine', mark: 'vieux-menu.sql' },
        { say: '`rm` supprime un fichier, sans corbeille. Je relis le chemin avant de valider.', cmd: 'rm /var/www/cantine/essais/vieux-menu.sql' },
        { say: 'Je vérifie : il a disparu. À toi.', cmd: 'ls -R /var/www/cantine' },
      ],
    },
  ],
}

import type { Mission, World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { allowed, firewallOn, isOn, knows, openPorts, passwordAllowed, readRoot, rulesOf, saveRules, setFirewall, setPassword, sshOption, trusts } from '../engine/host'
import { encrypt, sha256 } from '../engine/crypto'
import { certificate, INSTALLED, OFFERED, outdated } from '../engine/shell/serverCommands'
import { act, demo, example, find, has, modeOf, pick, put, server, shown, user, withKey } from './level'
import { ipOf, office, SELF } from './office'

/** Blue Team, deuxième partie : réduire ce qui dépasse, filtrer, chiffrer, sauvegarder, mettre à jour. */
const HOST = 'serveur.quai9.lan'
const SSHD = '/etc/ssh/sshd_config'
const ROBOT = '198.51.100.23'
type Setup = NonNullable<Mission['setup']>
const onServer = (prepare: (m: Machine, w: World) => void): Setup => (m, w) => { if (m.device === 'serveur') prepare(m, w) }
/** Le bureau, avec d'autres services installés sur le serveur. */
const open = (w: World, ...ports: number[]) => {
  w.net.devices.find((d) => d.id === 'serveur')!.ports = ports
  return w
}

export const portesOuvertes: Mission = {
  id: 'portes-ouvertes',
  title: 'Les portes oubliées',
  xp: 130,
  server: true,
  build: (seed) => open(office(seed), 21, 22, 23, 80),
  setup: withKey,
  steps: [
    find({
      say: 'Pour protéger un serveur, regarde-le d’abord comme un attaquant : de l’extérieur.',
      goal: 'Depuis ton poste, combien de ports répondent ? `nmap serveur.quai9.lan`',
      hints: ['nmap frappe à chaque porte et note celles qui s’ouvrent.', 'Compte les lignes marquées open.', `Tape \`nmap ${HOST}\` : il y en a 4.`],
      solve: () => [`nmap ${HOST}`],
      value: () => ['4', 'quatre'],
      wrong: 'Compte les lignes marquées open.',
    }),
    find({
      say: 'Quatre portes. L’une est un vieux terminal à distance, où tout passe en clair.',
      goal: 'Quel service faut-il fermer en premier ?',
      hints: ['SSH l’a remplacé, tu l’as vu.', 'Son port est le 23.', 'C’est telnet.'],
      value: () => ['telnet', '23', 'port 23', '23/tcp'],
      wrong: (v) => (/^(ftp|21)/.test(v) ? 'Le FTP parle en clair aussi, bien vu. Mais lui transporte des fichiers.' : 'Souviens-toi du niveau SSH : quel outil a-t-il remplacé ?'),
    }),
    act({
      seat: 'serveur',
      say: 'Le protéger ne sert à rien : personne ne l’utilise. On l’éteint, et on l’empêche de revenir.',
      goal: 'Sur le serveur : `sudo systemctl disable --now telnet`.',
      hints: ['disable : il ne démarrera plus tout seul.', '--now : il s’arrête aussi tout de suite.', 'Tape `sudo systemctl disable --now telnet`.'],
      solve: () => ['sudo systemctl disable --now telnet'],
      done: (_, w) => {
        const s = server(w).services?.telnet
        return s && !s.on && !s.enabled ? null : s && !s.on ? 'Il est arrêté, mais il reviendra au prochain démarrage. Ajoute disable.' : s && !s.enabled ? 'Il ne redémarrera plus, mais il tourne encore. Ajoute --now, ou stop.' : ''
      },
    }),
    act({
      seat: 'serveur',
      say: 'Le FTP envoie aussi ses mots de passe en clair. SSH sait déjà copier des fichiers.',
      goal: 'Éteins-le de la même façon. Son service s’appelle `vsftpd`.',
      hints: ['Même commande, autre nom.', 'systemctl, disable, --now, puis le nom.', 'Tape `sudo systemctl disable --now vsftpd`.'],
      solve: () => ['sudo systemctl disable --now vsftpd'],
      done: (_, w) => { const s = server(w).services?.vsftpd; return s && !s.on && !s.enabled ? null : '' },
    }),
    act({
      seat: 'poste',
      say: 'Vérifie de l’extérieur, là où se trouve l’attaquant.',
      goal: 'Relance le même `nmap` depuis ton poste.',
      hints: ['Lève-toi du serveur, ou tape exit.', 'Deux portes doivent rester : SSH et le site.', `Tape \`nmap ${HOST}\`.`],
      solve: () => [`nmap ${HOST}`],
      done: (a) => (shown(a, '22/tcp', '80/tcp') && !a.lines.some((l) => /^(21|23)\/tcp/.test(l)) ? null : ''),
    }),
  ],
  recap: [
    { term: 'Surface d’attaque', text: 'moins de portes, moins de risques' },
    { term: 'disable --now', text: 'arrête, et ne revient pas' },
    { term: 'Vérifier', text: 'du dehors, comme l’attaquant' },
  ],
  practice: 'sudo ss -tlnp',
  demos: [demo(1301, () => [
    { say: 'Chaque service qui écoute est une porte. `ss` les liste, vues de l’intérieur.', cmd: 'sudo ss -tlnp', mark: '0.0.0.0:3306' },
    { say: '3306, c’est une base de données. Personne ne s’en sert plus ici.', cmd: 'systemctl status mysql', mark: 'active (running)' },
    { say: 'Je l’arrête maintenant, et pour toujours.', cmd: 'sudo systemctl disable --now mysql' },
    { say: 'inactive, et disabled : elle ne reviendra pas au prochain démarrage.', cmd: 'systemctl status mysql', mark: 'inactive (dead)' },
    { say: 'La porte a disparu. Moins il y en a, moins il y en a à surveiller. À toi.', cmd: 'sudo ss -tlnp', table: [['Port', 'Service'], ['21', 'FTP'], ['22', 'SSH'], ['23', 'Telnet'], ['80', 'site web']] },
  ], { seat: 'serveur', build: () => open(example(1301), 22, 80, 3306) })],
}

export const pareFeu: Mission = {
  id: 'pare-feu',
  title: 'Un gardien à l’entrée',
  xp: 140,
  server: true,
  build: (seed) => open(office(seed), 22, 80, 3306),
  setup: withKey,
  steps: [
    find({
      say: 'La base de données sert au site, sur le serveur lui-même. Personne d’autre ne devrait la voir.',
      goal: 'La vois-tu depuis ton poste ? Trouve son port avec `nmap serveur.quai9.lan`.',
      hints: ['Son nom est mysql.', 'Le port est au début de la ligne.', `Tape \`nmap ${HOST}\` : c’est 3306.`],
      solve: () => [`nmap ${HOST}`],
      value: () => ['3306', '3306/tcp'],
      wrong: 'Cherche la ligne mysql : le port est au début.',
    }),
    find({
      seat: 'serveur',
      say: 'Impossible de l’éteindre : le site s’en sert. Il faut un [pare-feu]. Ubuntu en a un : `ufw`.',
      goal: 'Est-il allumé ? Demande-lui : `sudo ufw status`.',
      hints: ['ufw veut dire : pare-feu sans complication.', 'La réponse tient en un mot, après Status.', 'Tape `sudo ufw status` : il est inactive.'],
      solve: () => ['sudo ufw status'],
      value: () => ['inactive', 'non', 'inactif', 'éteint', 'Status: inactive'],
      wrong: 'Recopie le mot écrit après Status.',
    }),
    act({
      seat: 'serveur',
      say: 'Allumé, il bloque tout ce qui n’est pas permis. Y compris SSH, donc toi.',
      goal: 'Autorise SSH avant de l’allumer : `sudo ufw allow 22/tcp`.',
      hints: ['allow veut dire : laisser entrer.', '22, c’est le port de SSH.', 'Tape `sudo ufw allow 22/tcp`.'],
      solve: () => ['sudo ufw allow 22/tcp'],
      done: (_, w) => (rulesOf(server(w)).some((r) => r.action !== 'deny' && r.port.split(',').includes('22')) ? null : firewallOn(server(w)) ? 'Il est allumé sans règle pour SSH : depuis ton poste, tu serais enfermé dehors.' : ''),
    }),
    act({
      seat: 'serveur',
      say: 'Le site doit rester ouvert aux visiteurs.',
      goal: 'Autorise le port 80, puis allume le pare-feu avec `sudo ufw enable`.',
      hints: ['Même commande que pour SSH, avec 80.', 'Ensuite seulement, enable.', 'Tape `sudo ufw allow 80/tcp`, puis `sudo ufw enable`.'],
      solve: () => ['sudo ufw allow 80/tcp', 'sudo ufw enable'],
      done: (_, w) => {
        const m = server(w)
        if (!firewallOn(m)) return ''
        return allowed(m, ipOf(w, SELF), 80) ? (allowed(m, ipOf(w, SELF), 22) ? null : 'Il est allumé, mais SSH n’est plus autorisé.') : 'Il est allumé, mais les visiteurs sont bloqués : autorise le port 80.'
      },
    }),
    act({
      seat: 'poste',
      say: 'Le gardien est en place. Vérifie du dehors.',
      goal: 'Relance `nmap serveur.quai9.lan` depuis ton poste. La base doit avoir disparu.',
      hints: ['Retourne à ton poste.', 'filtered veut dire : le pare-feu ne répond même pas.', `Tape \`nmap ${HOST}\`.`],
      solve: () => [`nmap ${HOST}`],
      done: (a) => (shown(a, '22/tcp', '80/tcp', 'filtered') && !shown(a, '3306/tcp') ? null : ''),
    }),
  ],
  recap: [
    { term: 'ufw', text: 'bloque tout, sauf ce que tu permets' },
    { term: 'D’abord 22', text: 'sinon tu t’enfermes dehors' },
    { term: 'filtered', text: 'aucune réponse : le pare-feu jette' },
  ],
  practice: 'sudo ufw allow 22/tcp && sudo ufw enable && sudo ufw status',
  demos: [demo(1302, () => [
    { say: 'Un [pare-feu] lit chaque paquet qui arrive, et décide : il passe, ou il est jeté.', cmd: 'sudo ufw status', mark: 'inactive' },
    { say: 'Je commence toujours par SSH. Sinon, je coupe la branche où je suis assise.', cmd: 'sudo ufw allow 22/tcp', mark: 'Rules updated' },
    { say: 'Maintenant, je l’allume.', cmd: 'sudo ufw enable', mark: 'active' },
    { say: 'deny (incoming) : tout ce qui entre est refusé, sauf la liste.', cmd: 'sudo ufw status verbose', mark: 'deny (incoming)' },
    { say: 'Ici, le site est donc fermé aux visiteurs : il manque le port 80. À toi de faire mieux.', table: [['Port', 'Sort'], ['22', 'passe'], ['80', 'jeté'], ['3306', 'jeté']], front: 'terminal' },
  ], { seat: 'serveur', build: () => open(example(1302), 22, 80, 3306) })],
}

const rules = (m: Machine, ...more: { action: 'allow' | 'deny'; port: string; from?: string }[]) => {
  saveRules(m, more.map((r) => ({ proto: r.port === 'any' ? 'any' : 'tcp', from: '0.0.0.0/0', ...r })))
  setFirewall(m, true)
}
export const pareFeuPrecis: Mission = {
  id: 'pare-feu-precis',
  title: 'Entrée du personnel',
  xp: 140,
  server: true,
  build: (seed) => open(office(seed), 22, 80),
  setup: (m, w) => { withKey(m, w); if (m.device === 'serveur') rules(m, { action: 'allow', port: '22' }, { action: 'allow', port: '80' }) },
  steps: [
    find({
      seat: 'serveur',
      say: 'Le site est pour tous. SSH, non : seule l’administration en a besoin.',
      goal: 'Quelle règle ouvre SSH au monde entier ? Son numéro : `sudo ufw status numbered`.',
      hints: ['Cherche le port 22.', 'Anywhere veut dire : depuis n’importe où.', 'Tape `sudo ufw status numbered` : c’est la règle 1.'],
      solve: () => ['sudo ufw status numbered'],
      value: () => ['1', '[1]', '[ 1]'],
      wrong: 'Le numéro est entre crochets, au début de la ligne du port 22.',
    }),
    act({
      seat: 'serveur',
      say: 'Une règle peut viser une seule adresse, avec `from`.',
      goal: 'Autorise SSH depuis ton poste seulement. Son adresse est sur le plan.',
      hints: ['La forme : allow from <adresse> to any port 22.', 'Ajoute proto tcp à la fin.', 'Avec l’adresse de ton poste : `sudo ufw allow from 192.168.1.20 to any port 22 proto tcp`.'],
      solve: (w) => [`sudo ufw allow from ${ipOf(w, SELF)} to any port 22 proto tcp`],
      done: (_, w) => {
        const mine = rulesOf(server(w)).filter((r) => r.action === 'allow' && r.port === '22' && r.from !== '0.0.0.0/0')
        if (!mine.length) return ''
        return mine.some((r) => r.from.replace('/32', '') === ipOf(w, SELF)) ? null : mine.some((r) => r.from.includes('/')) ? 'Là, tout le bureau peut entrer. Vise l’adresse de ton poste, seule.' : 'Ce n’est pas l’adresse de ton poste. Relis le plan.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Ta porte à toi est prête. Ferme l’entrée générale.',
      goal: 'Supprime la règle qui ouvre SSH à tous : `sudo ufw delete allow 22/tcp`.',
      hints: ['delete, puis la règle exactement comme elle a été écrite.', 'delete 1 marche aussi : c’est son numéro.', 'Tape `sudo ufw delete allow 22/tcp`.'],
      solve: () => ['sudo ufw delete allow 22/tcp'],
      done: (_, w) => {
        const m = server(w)
        if (!allowed(m, ipOf(w, SELF), 22)) return 'Ton poste ne peut plus entrer. Remets la règle avec son adresse.'
        if (!allowed(m, ROBOT, 80)) return 'Le site est fermé aux visiteurs. Remets : sudo ufw allow 80/tcp.'
        return allowed(m, ROBOT, 22) ? '' : null
      },
    }),
    pick({
      seat: 'serveur',
      say: `L’adresse ${ROBOT} harcèle le site. On ajoute une règle deny, tout en bas de la liste.`,
      goal: 'ufw lit de haut en bas, et s’arrête à la première règle qui correspond. Résultat ?',
      among: [['Elle est bloquée', 'La règle du port 80 est au-dessus : elle correspond déjà.'], ['Elle voit encore le site', null], ['Tout le monde est bloqué', 'La règle ne vise que cette adresse.']],
      hints: ['Quelle règle lit-il en premier pour le port 80 ?', 'allow 80 est au-dessus de deny.', 'Il lit allow 80, s’arrête, et la laisse passer.'],
    }),
    act({
      seat: 'serveur',
      say: 'L’ordre compte. Avec insert 1, la règle se place tout en haut.',
      goal: `Bloque-la en premier : \`sudo ufw insert 1 deny from ${ROBOT}\`.`,
      hints: ['insert, puis la position, puis la règle.', 'Vérifie avec sudo ufw status numbered.', `Tape \`sudo ufw insert 1 deny from ${ROBOT}\`.`],
      solve: () => [`sudo ufw insert 1 deny from ${ROBOT}`],
      done: (_, w) => {
        const m = server(w)
        if (!allowed(m, ROBOT, 80)) return allowed(m, ipOf(w, SELF), 80) ? null : 'Tout le monde est bloqué, clients compris. Vise une seule adresse, avec from.'
        return rulesOf(m).some((r) => r.action === 'deny') ? 'La règle existe, mais trop bas : allow 80 passe avant. Supprime-la, puis insert 1.' : ''
      },
    }),
  ],
  recap: [
    { term: 'from', text: 'une règle pour une seule adresse' },
    { term: 'L’ordre', text: 'la première règle qui correspond décide' },
    { term: 'insert 1', text: 'place une règle tout en haut' },
  ],
  practice: 'sudo ufw status numbered',
  demos: [demo(1303, (w) => [
    { say: 'Le pare-feu marche déjà. Mais SSH est ouvert au monde entier : Anywhere.', cmd: 'sudo ufw status numbered', mark: 'Anywhere' },
    { say: 'Je veux que l’imprimante ne puisse pas appeler le serveur. Je vise son adresse.', cmd: `sudo ufw deny from ${ipOf(w, 'imprimante')}`, mark: 'Rule added', spot: 'imprimante' },
    { say: 'Ma règle est la troisième. ufw lit de haut en bas : la 1 et la 2 passent avant.', cmd: 'sudo ufw status numbered', mark: '[ 3]' },
    { say: 'Elle ne sert donc à rien ici. Je la retire par son numéro.', cmd: 'sudo ufw delete 3', mark: 'Rule deleted' },
    { say: 'Je la remets en haut.', cmd: `sudo ufw insert 1 deny from ${ipOf(w, 'imprimante')}` },
    { say: 'Première lue, première appliquée. À toi.', cmd: 'sudo ufw status numbered', mark: 'DENY IN' },
  ], { seat: 'serveur', setup: onServer((m) => rules(m, { action: 'allow', port: '22' }, { action: 'allow', port: '80' })) })],
}

const DOCS = '/home/tech/Documents'
const PHRASE = 'mouette-4-quais'
const letters: Setup = (m) => {
  if (m.device !== 'poste') return
  put(m, `${DOCS}/salaires.csv`, 'nom;salaire\nlea;2140\nnina;2210\n', 'tech', 0o600)
  put(m, `${DOCS}/reponse.enc`, `${encrypt('Bien reçu. Virement prévu jeudi.\nLe comptable\n', PHRASE)}\n`, 'tech')
}
const ENC = 'openssl enc -aes-256-cbc -pbkdf2 -a'
export const chiffrer: Mission = {
  id: 'chiffrer',
  title: 'Illisible sans le secret',
  xp: 130,
  build: (seed) => office(seed),
  setup: letters,
  steps: [
    act({
      say: 'Les salaires doivent partir chez le comptable, par mail. Un mail se lit comme une carte postale.',
      goal: 'Va dans `Documents`, puis chiffre : `openssl enc -aes-256-cbc -pbkdf2 -a -in salaires.csv -out salaires.enc`',
      hints: ['-in : le fichier lisible. -out : le fichier chiffré.', 'Choisis un mot de passe, et tape-le deux fois.', `Tape \`cd ~/Documents\`, puis \`${ENC} -in salaires.csv -out salaires.enc\`.`],
      solve: () => [`cd ${DOCS}`, `${ENC} -in salaires.csv -out salaires.enc`, PHRASE, PHRASE],
      done: (a) => {
        const file = ['salaires.enc', `${DOCS}/salaires.enc`, '/home/tech/salaires.enc'].find((p) => has(a.machine, p.startsWith('/') ? p : `${a.machine.cwd}/${p}`))
        return file && readRoot(a.machine, file.startsWith('/') ? file : `${a.machine.cwd}/${file}`).startsWith('U2FsdGVkX1') ? null : ''
      },
    }),
    pick({
      say: 'Affiche `salaires.enc` avec cat. C’est ce que verrait un curieux.',
      goal: 'Sans le mot de passe, que peut-il en tirer ?',
      among: [['Les noms, mais pas les montants', 'Tout le contenu est chiffré, d’un bloc.'], ['Rien d’utile', null], ['Tout, avec un bon ordinateur', 'AES-256 : tous les ordinateurs du monde n’y suffiraient pas. Sauf si le mot de passe est faible.']],
      hints: ['Regarde le contenu : `cat salaires.enc`.', 'Aucun nom, aucun chiffre lisible.', 'Rien. Le seul point faible, c’est le mot de passe.'],
    }),
    find({
      say: `Le comptable a répondu avec \`reponse.enc\`. Son mot de passe : ${PHRASE}.`,
      goal: 'Déchiffre-le en ajoutant `-d`. Quel jour est prévu le virement ?',
      hints: ['La même commande, avec -d, et reponse.enc après -in.', 'Sans -out, le texte s’affiche à l’écran.', `Tape \`${ENC} -d -in reponse.enc\` : c’est jeudi.`],
      solve: () => [`${ENC} -d -in reponse.enc`, PHRASE],
      value: () => 'jeudi',
      wrong: 'Déchiffre reponse.enc avec -d : le jour est dans la première phrase.',
    }),
    pick({
      say: 'Le même mot de passe ferme et ouvre : c’est un chiffrement symétrique. Les deux doivent l’avoir.',
      goal: 'Comment le donner au comptable ?',
      among: [['Dans le même mail', 'Qui vole le mail a le coffre et la clé.'], ['Par téléphone', null], ['Dans le nom du fichier', 'Le nom se lit sans rien déchiffrer.']],
      hints: ['Le voleur du mail ne doit pas avoir la clé.', 'Il faut un autre chemin.', 'Par téléphone : deux chemins différents, deux vols à réussir.'],
    }),
    pick({
      say: 'Avec SSH, tu as utilisé deux clés : l’une ferme, l’autre ouvre. C’est l’asymétrique.',
      goal: 'Quel est son avantage ?',
      among: [['Aucun secret à transmettre', null], ['Il est plus rapide', 'Au contraire, il est plus lent. On combine donc souvent les deux.'], ['Il n’y a rien à protéger', 'La clé privée reste un secret.']],
      hints: ['Quelle clé as-tu donnée au serveur ?', 'La clé publique peut voyager sans risque.', 'On publie le cadenas, on garde la clé : rien de secret ne voyage.'],
    }),
  ],
  recap: [
    { term: 'Symétrique', text: 'un seul secret, partagé' },
    { term: 'Asymétrique', text: 'un cadenas public, une clé privée' },
    { term: 'Le secret', text: 'passe par un autre chemin que le fichier' },
  ],
  practice: 'openssl enc -aes-256-cbc -pbkdf2 -a -in /etc/hostname',
  demos: [demo(1304, () => [
    { say: 'Je veux protéger ce fichier. Pour l’instant, tout le monde peut le lire.', cmd: 'cat notes.txt', mark: 'Pense-bête' },
    { say: 'openssl chiffre avec AES. Je donne le fichier d’entrée, puis celui de sortie.', cmd: `${ENC} -in notes.txt -out notes.enc` },
    { say: 'Je choisis un mot de passe. Rien ne s’affiche.', cmd: 'ancre-lente-soir' },
    { say: 'Une deuxième fois, pour éviter la faute de frappe.', cmd: 'ancre-lente-soir' },
    { say: 'Voilà ce que voit un curieux.', cmd: 'cat notes.enc', mark: 'U2FsdGVkX1' },
    { say: 'Pour relire : la même commande, avec `-d`, comme déchiffrer.', cmd: `${ENC} -d -in notes.enc` },
    { say: 'Le bon mot de passe, et le texte revient. À toi.', cmd: 'ancre-lente-soir', mark: 'Pense-bête' },
  ])],
}

const CAP = '/home/tech/captures'
const captures: Setup = (m) => {
  if (m.device !== 'poste') return
  put(m, `${CAP}/http.pcap`, [
    'PCAP',
    '12:04:01.112 IP 192.0.2.14.51544 > 203.0.113.30.80: Flags [P.], length 142\tPOST /login HTTP/1.1\tHost: forum.example\tuser=oda&pass=Phare1987',
    '12:04:01.140 IP 203.0.113.30.80 > 192.0.2.14.51544: Flags [P.], length 88\tHTTP/1.1 200 OK\tBienvenue Oda',
    '',
  ].join('\n'), 'tech')
  put(m, `${CAP}/https.pcap`, [
    'PCAP',
    '12:06:10.020 IP 192.0.2.14.51620 > 203.0.113.30.443: Flags [P.], length 517\t....."..x.K..server_name: banque.example..h2.',
    '12:06:10.051 IP 203.0.113.30.443 > 192.0.2.14.51620: Flags [P.], length 1240\t...z..q9.~..W.....u...;.@..',
    '12:06:10.090 IP 192.0.2.14.51620 > 203.0.113.30.443: Flags [P.], length 214\t....7d.;.k..9.>.....Lq...Z.a.',
    '',
  ].join('\n'), 'tech')
  put(m, `${CAP}/exemple.pcap`, [
    'PCAP',
    '11:58:20.301 IP 192.0.2.31.50210 > 203.0.113.20.80: Flags [P.], length 96\tGET /port?ville=brest HTTP/1.1\tHost: meteo.example',
    '11:58:20.330 IP 203.0.113.20.80 > 192.0.2.31.50210: Flags [P.], length 60\tHTTP/1.1 200 OK\tVent fort demain',
    '',
  ].join('\n'), 'tech')
}
export const espion: Mission = {
  id: 'espion',
  title: 'Ce que voit un espion',
  xp: 120,
  build: (seed) => office(seed),
  setup: captures,
  steps: [
    find({
      say: 'Deux captures du Wi-Fi d’un café, faites pour nous par un volontaire. La première : un site en HTTP.',
      goal: 'Quel mot de passe y lis-tu ? `tcpdump -A -r captures/http.pcap`',
      hints: ['-r relit une capture, -A montre le contenu des paquets.', 'Cherche pass= dans le premier paquet.', 'Tape `tcpdump -A -r captures/http.pcap` : c’est Phare1987.'],
      solve: () => ['tcpdump -A -r captures/http.pcap'],
      value: () => ['Phare1987', 'pass=Phare1987'],
      wrong: 'Le mot de passe suit pass=, sans autre signe.',
    }),
    find({
      say: 'En HTTP, chaque appareil sur la route peut lire. La deuxième capture est en [HTTPS].',
      goal: 'Dans `captures/https.pcap`, un seul nom reste lisible. Lequel ?',
      hints: ['Même commande, avec l’autre fichier.', 'Le nom du site voyage en clair, dans le premier paquet.', 'Tape `tcpdump -A -r captures/https.pcap` : c’est banque.example.'],
      solve: () => ['tcpdump -A -r captures/https.pcap'],
      value: () => 'banque.example',
      wrong: 'Un nom de site, dans le premier paquet, après server_name.',
    }),
    pick({
      say: 'Pages, mots de passe, montants : tout le reste est chiffré.',
      goal: 'Que sait encore l’espion ?',
      among: [['Rien du tout', 'Relis les lignes : deux adresses, une heure, un nom de site.'], ['Qui parle à qui, et quand', null], ['Le solde du compte', 'Le contenu est chiffré.']],
      hints: ['Relis le début de chaque ligne.', 'Il voit les adresses, l’heure, la taille.', 'Il sait qui parle à quel site, et quand. Pas ce qui se dit.'],
    }),
    pick({
      say: 'Un site inconnu affiche un cadenas dans la barre d’adresse.',
      goal: 'Que prouve ce cadenas ?',
      among: [['Le site est honnête', 'Un site piégé affiche aussi un cadenas : il est gratuit.'], ['Personne ne lit en route', null], ['Le site n’a pas de virus', 'Le cadenas protège le trajet, pas le contenu.']],
      hints: ['HTTPS protège le trajet.', 'Il ne dit rien de celui qui est au bout.', 'Tu parles en privé… peut-être à un escroc.'],
    }),
  ],
  recap: [
    { term: 'HTTP', text: 'une carte postale' },
    { term: 'HTTPS', text: 'une enveloppe fermée : l’adresse reste visible' },
    { term: 'Cadenas', text: 'trajet sûr, pas forcément honnête' },
  ],
  practice: 'sudo tcpdump -c 5 -A port 80',
  demos: [demo(1305, () => [
    { say: 'tcpdump enregistre les paquets qui passent. Sur ses propres réseaux, ou avec un accord écrit.', cmd: 'tcpdump -r captures/exemple.pcap', mark: '192.0.2.31.50210 > 203.0.113.20.80' },
    { say: 'Une ligne par paquet : l’heure, qui parle, à qui, sur quel port.', table: [['Morceau', 'Sens'], ['192.0.2.31', 'le visiteur'], ['203.0.113.20', 'le site'], ['.80', 'le port HTTP']], front: 'terminal' },
    { say: '`-A` ouvre les paquets. En HTTP, tout est lisible, jusqu’à la ville cherchée.', cmd: 'tcpdump -A -r captures/exemple.pcap', mark: 'ville=brest' },
    { say: 'La réponse aussi. À toi : cherche plus grave.', mark: 'Vent fort demain', front: 'terminal' },
  ], { setup: captures })],
}

const CRT = '/etc/nginx/ssl/intranet.crt'
const NAME = 'intranet.quai9.lan'
const certs = onServer((m) => {
  put(m, CRT, certificate({ subject: NAME, issuer: 'Autorité du port', from: 'Jan 11 00:00:00 2025 GMT', to: 'Jan 11 23:59:59 2026 GMT' }), 'root')
  put(m, '/home/admin/certificats/a.crt', certificate({ subject: NAME, issuer: NAME, from: 'Jan 12 00:00:00 2026 GMT', to: 'Jan 10 23:59:59 2036 GMT' }))
  put(m, '/home/admin/certificats/b.crt', certificate({ subject: NAME, issuer: 'Autorité du port', from: 'Jan 12 00:00:00 2026 GMT', to: 'Jan 12 23:59:59 2027 GMT' }))
  put(m, '/home/admin/exemple.crt', certificate({ subject: 'wiki.example', issuer: 'Autorité du port', from: 'Sep  1 00:00:00 2025 GMT', to: 'Sep  1 23:59:59 2026 GMT' }))
})
const NEXT = 'b.crt'
export const certificat: Mission = {
  id: 'certificat',
  title: 'Le cadenas a expiré',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  setup: certs,
  steps: [
    find({
      seat: 'serveur',
      say: 'Ce matin, 12 janvier, les navigateurs refusent l’intranet. Son [certificat] est `/etc/nginx/ssl/intranet.crt`.',
      goal: 'Jusqu’à quand valait-il ? `openssl x509 -in /etc/nginx/ssl/intranet.crt -noout -dates`',
      hints: ['La date de fin est après notAfter.', 'Jan 11, c’est le 11 janvier : hier.', `Tape \`openssl x509 -in ${CRT} -noout -dates\` : 11 janvier 2026.`],
      solve: () => [`openssl x509 -in ${CRT} -noout -dates`],
      value: () => ['Jan 11 23:59:59 2026 GMT', 'notAfter=Jan 11 23:59:59 2026 GMT', 'Jan 11 2026', 'Jan 11', '11 jan', '11 janvier', '11 janvier 2026', '11/01/2026', '11/01', '11 janvier 2026 23:59:59', 'hier'],
      wrong: (v) => (v.includes('2025') ? 'Ça, c’est le début : notBefore. Cherche la fin.' : 'Lis la date après notAfter.'),
    }),
    pick({
      seat: 'serveur',
      say: 'Il a expiré hier soir. Pourtant, rien n’a été piraté.',
      goal: 'Pourquoi un certificat a-t-il une date de fin ?',
      among: [['Pour faire payer les sites', 'Beaucoup sont gratuits, et expirent encore plus vite.'], ['Pour qu’une clé volée ne serve pas toujours', null], ['Parce que le chiffrement s’use', 'Les maths ne s’usent pas.']],
      hints: ['Imagine qu’on vole la clé du site, sans que tu le saches.', 'Combien de temps le voleur peut-il se faire passer pour toi ?', 'Jusqu’à la date de fin. Plus elle est proche, mieux c’est.'],
    }),
    find({
      seat: 'serveur',
      say: 'Deux remplaçants attendent dans `certificats`. L’un s’est signé lui-même : aucun navigateur n’en voudra.',
      goal: 'Lequel est signé par l’Autorité du port ? Ajoute `-issuer` à la commande.',
      hints: ['issuer : celui qui a signé.', 'Regarde certificats/a.crt, puis certificats/b.crt.', `Tape \`openssl x509 -in certificats/b.crt -noout -issuer\` : c’est b.crt.`],
      solve: () => ['openssl x509 -in certificats/a.crt -noout -issuer', 'openssl x509 -in certificats/b.crt -noout -issuer', 'ls certificats'],
      value: () => ['b.crt', 'b', 'certificats/b.crt'],
      wrong: 'Affiche l’issuer des deux : l’un porte le nom de l’Autorité du port.',
    }),
    act({
      seat: 'serveur',
      say: 'Le bon certificat doit prendre la place de l’ancien.',
      goal: 'Copie-le sur `/etc/nginx/ssl/intranet.crt`.',
      hints: ['cp, la source, puis la destination.', 'Ce dossier est à root : sudo.', `Tape \`sudo cp certificats/b.crt ${CRT}\`.`],
      solve: () => [`sudo cp certificats/${NEXT} ${CRT}`],
      done: (_, w) => {
        const now = readRoot(server(w), CRT)
        if (now === readRoot(server(w), `/home/admin/certificats/${NEXT}`)) return null
        return now === readRoot(server(w), '/home/admin/certificats/a.crt') ? 'Celui-ci s’est signé lui-même. Prends l’autre.' : ''
      },
    }),
    act({
      seat: 'serveur',
      say: 'nginx garde encore l’ancien en mémoire.',
      goal: 'Redémarre-le.',
      hints: ['Comme SSH, il lit ses fichiers au démarrage.', 'systemctl restart, puis son nom.', 'Tape `sudo systemctl restart nginx`.'],
      solve: () => ['sudo systemctl restart nginx'],
      done: (a, w) => (/systemctl\s+(restart|reload)\s+nginx/.test(a.cmd) && !a.lines.length && isOn(server(w), 'nginx') ? null : ''),
    }),
  ],
  recap: [
    { term: 'Certificat', text: 'une carte d’identité signée, avec une fin' },
    { term: 'issuer', text: 'qui l’a signée ? Jamais soi-même' },
    { term: 'notAfter', text: 'à noter dans le calendrier' },
  ],
  practice: 'openssl s_client -connect example.com:443 </dev/null | openssl x509 -noout -dates',
  demos: [demo(1306, () => [
    { say: 'Pour prouver qui il est, un site montre un [certificat]. À l’œil nu, c’est illisible.', cmd: 'cat exemple.crt', mark: 'BEGIN CERTIFICATE' },
    { say: 'openssl le traduit. subject : à qui il appartient.', cmd: 'openssl x509 -in exemple.crt -noout -subject', mark: 'wiki.example' },
    { say: 'issuer : qui l’a signé. C’est cette signature que ton navigateur vérifie.', cmd: 'openssl x509 -in exemple.crt -noout -issuer', mark: 'Autorité du port' },
    { say: 'dates : du premier au dernier jour. Après, le navigateur bloque la page. À toi.', cmd: 'openssl x509 -in exemple.crt -noout -dates', mark: 'notAfter=Sep  1 23:59:59 2026 GMT' },
  ], { seat: 'serveur', setup: certs })],
}

const VAULT = '/mnt/coffre'
const SAVED = '/srv/sauvegardes'
const FILES: Record<string, string> = {
  'clients.db': 'Cargo du Nord;4 conteneurs\nPêche du Large;1 conteneur\nVrac Atlantique;9 conteneurs\n',
  'planning.csv': 'lundi;grue 1\nmardi;cargo\n',
  'site.tar': 'archive du site\n',
}
const backups = onServer((m) => {
  for (const [name, text] of Object.entries(FILES)) {
    put(m, `${SAVED}/${name}`, name === 'clients.db' ? text.slice(0, 40) : text)
    put(m, `${VAULT}/${name}`, text)
  }
  put(m, `${SAVED}/liste.sha256`, Object.entries(FILES).map(([name, text]) => `${sha256(text)}  ${name}\n`).join(''))
})
export const sauvegarde: Mission = {
  id: 'sauvegarde',
  title: 'La sauvegarde qui ment',
  xp: 120,
  server: true,
  build: (seed) => office(seed),
  setup: backups,
  steps: [
    find({
      seat: 'serveur',
      say: 'Le disque a eu des erreurs cette nuit. Nos sauvegardes sont là, mais sont-elles bonnes ?',
      goal: 'Dans `/srv/sauvegardes`, lance `sha256sum -c liste.sha256`. Quel fichier est abîmé ?',
      hints: ['Entre d’abord dans le dossier, avec cd.', 'Cherche le mot FAILED.', 'Tape `cd /srv/sauvegardes && sha256sum -c liste.sha256` : c’est clients.db.'],
      solve: () => [`cd ${SAVED}`, 'sha256sum -c liste.sha256'],
      value: () => 'clients.db',
      wrong: 'Le nom est au début de la ligne qui finit par FAILED.',
    }),
    act({
      seat: 'serveur',
      say: 'Sans ce contrôle, on l’aurait découvert le jour du drame. Une autre copie existe, dans `/mnt/coffre`.',
      goal: 'Remplace le fichier abîmé par celui du coffre.',
      hints: ['cp, la source, puis la destination.', 'La source est `/mnt/coffre/clients.db`.', 'Tape `cp /mnt/coffre/clients.db /srv/sauvegardes/`.'],
      solve: () => [`cp ${VAULT}/clients.db ${SAVED}/`],
      done: (_, w) => (readRoot(server(w), `${SAVED}/clients.db`) === FILES['clients.db'] ? null : readRoot(server(w), `${VAULT}/clients.db`) !== FILES['clients.db'] ? 'Aïe : tu as copié dans l’autre sens. La bonne copie est perdue. Rejoue le niveau.' : ''),
    }),
    act({
      seat: 'serveur',
      say: 'Copié ne veut pas dire réparé.',
      goal: 'Relance le contrôle : les trois lignes doivent finir par OK.',
      hints: ['La même commande qu’au début.', 'Tu dois être dans /srv/sauvegardes.', 'Tape `cd /srv/sauvegardes && sha256sum -c liste.sha256`.'],
      solve: () => [`cd ${SAVED} && sha256sum -c liste.sha256`],
      done: (a) => (shown(a, 'clients.db: OK', 'site.tar: OK') ? null : ''),
    }),
    pick({
      say: 'Un [rançongiciel] chiffre le serveur, et tous les disques qui y sont branchés.',
      goal: 'Quelle copie te sauve ?',
      among: [['Celle de /srv/sauvegardes', 'Elle est sur le serveur : chiffrée, comme le reste.'], ['Celle de /mnt/coffre, toujours branché', 'Branché, donc chiffré aussi.'], ['Celle rangée ailleurs, débranchée', null]],
      hints: ['Il chiffre tout ce qu’il peut atteindre.', 'Un disque débranché ne s’atteint pas.', 'Règle du 3-2-1 : trois copies, deux supports, une ailleurs.'],
    }),
    pick({
      say: 'La sauvegarde tourne toutes les nuits, sans erreur, depuis un an.',
      goal: 'Quand sais-tu vraiment qu’elle marche ?',
      among: [['Quand le script dit OK', 'Un script peut copier du vide, sans la moindre erreur.'], ['Quand tu as déjà tout remis en place', null], ['Quand le disque est neuf', 'Un disque neuf peut mourir demain.']],
      hints: ['Copier est facile. Et relire ?', 'Il faut l’essayer avant d’en avoir besoin.', 'Une sauvegarde jamais restaurée n’est qu’un espoir. On s’entraîne.'],
    }),
  ],
  recap: [
    { term: '3-2-1', text: 'trois copies, deux supports, une ailleurs' },
    { term: 'Contrôler', text: 'les empreintes, à chaque fois' },
    { term: 'Restaurer', text: 's’entraîner avant le drame' },
  ],
  practice: 'cp -r ~/Documents /tmp/copie && diff -r ~/Documents /tmp/copie',
  demos: [demo(1307, () => [
    { say: 'Je sauvegarde un fichier. Une copie, au même endroit : ce n’est qu’un début.', cmd: 'cp a-faire.txt copie.txt' },
    { say: 'Je note l’[empreinte] de l’original, le jour où je sais qu’il est bon.', cmd: 'sha256sum copie.txt > copie.sha256' },
    { say: 'Le temps passe. Le disque s’abîme, sans prévenir.', cmd: 'echo x >> copie.txt' },
    { say: 'Le fichier est toujours là. À l’œil, rien d’anormal.', cmd: 'ls -l copie.txt', mark: 'copie.txt' },
    { say: 'Seule l’empreinte dit la vérité. À toi.', cmd: 'sha256sum -c copie.sha256', mark: 'FAILED' },
  ], { seat: 'serveur' })],
}

const stock = onServer((m) => {
  put(m, INSTALLED, 'amarre 3.1.4\nnginx 1.24.0-7\nopenssh-server 9.6p1-3\ntzdata 2025b\n', 'root')
  put(m, OFFERED, 'amarre 3.2.1\nnginx 1.24.0-9\nopenssh-server 9.6p1-3\ntzdata 2026a\n', 'root')
})
const BULLETIN = 'http://bulletin.example/'
export const miseAJour: Mission = {
  id: 'mise-a-jour',
  title: 'La faille a déjà un nom',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  setup: stock,
  steps: [
    find({
      seat: 'serveur',
      say: 'La plupart des attaques passent par des failles connues, déjà corrigées. Encore faut-il installer la correction.',
      goal: 'Combien de paquets sont en retard ? `apt list --upgradable`',
      hints: ['Chaque ligne est un programme à mettre à jour.', 'Ne compte pas la ligne Listing.', 'Tape `apt list --upgradable` : il y en a 3.'],
      solve: () => ['apt list --upgradable'],
      value: () => ['3', 'trois'],
      wrong: 'Compte les lignes qui finissent par upgradable from.',
    }),
    find({
      say: 'Trois retards, mais une seule urgence. Le site `bulletin.example` publie les failles connues.',
      goal: 'Ouvre http://bulletin.example dans le navigateur. Quel paquet est le plus urgent ?',
      hints: ['Compare les notes de gravité, sur 10.', 'Une faille déjà utilisée passe avant tout.', 'C’est amarre : 9,8 sur 10, et déjà exploitée.'],
      value: () => ['amarre', 'CVE-2026-99009', 'amarre 3'],
      wrong: 'Regarde la note de gravité, et si des attaquants s’en servent déjà.',
    }),
    pick({
      say: 'Gravité 9,8. Déjà utilisée. Et ce logiciel ouvre nos portes.',
      goal: 'Quand installes-tu la correction ?',
      among: [['À la maintenance de mars', 'Deux mois avec une porte connue de tous.'], ['Maintenant, après une sauvegarde', null], ['Maintenant, sans rien préparer', 'Et si la mise à jour casse le site ? Une sauvegarde prend dix minutes.']],
      hints: ['Chaque heure compte.', 'Mais une mise à jour peut mal se passer.', 'Tout de suite, avec un retour en arrière possible.'],
    }),
    act({
      seat: 'serveur',
      say: 'La sauvegarde est faite. `update` regarde ce qui existe, `upgrade` l’installe.',
      goal: 'Installe les mises à jour : `sudo apt update`, puis `sudo apt upgrade`.',
      hints: ['Il faut root pour installer.', 'Réponds y quand il demande de continuer.', 'Tape `sudo apt update`, puis `sudo apt upgrade`, puis y.'],
      solve: () => ['sudo apt update', 'sudo apt upgrade', 'y'],
      done: (_, w) => (outdated(server(w)).length ? (outdated(server(w)).some(([n]) => n === 'amarre') ? '' : 'Le plus urgent est fait. Installe aussi les autres : sudo apt upgrade.') : null),
    }),
    pick({
      say: 'Le même jour, des milliers de robots cherchent les serveurs en retard.',
      goal: 'Comment ne plus jamais oublier ?',
      among: [['Y penser chaque matin', 'Un jour, tu seras en vacances.'], ['Automatiser les mises à jour de sécurité', null], ['Ne rien installer sur le serveur', 'Même un serveur nu a des dizaines de programmes.']],
      hints: ['Une machine n’oublie pas.', 'Ubuntu sait le faire, avec unattended-upgrades.', 'On automatise la sécurité, et on surveille le reste.'],
    }),
  ],
  recap: [
    { term: 'CVE', text: 'le numéro d’une faille connue' },
    { term: 'Gravité', text: 'de 0 à 10 ; déjà exploitée, elle passe devant' },
    { term: 'apt upgrade', text: 'après une sauvegarde' },
  ],
  practice: 'sudo apt update && apt list --upgradable',
  demos: [demo(1308, () => [
    { say: 'Un programme installé vieillit. apt compare ma version avec la dernière.', cmd: 'apt list --upgradable', mark: 'upgradable from: 1.24.0-7' },
    { say: 'Quand une faille est trouvée, elle reçoit un numéro public. Les attaquants lisent aussi.', visit: BULLETIN, mark: 'CVE-2026-99014' },
    { say: 'nginx : gravité moyenne, aucune attaque connue. Je le fais aujourd’hui, sans paniquer.', visit: BULLETIN, mark: '5,3' },
    { say: 'Un seul paquet : `install` le met à jour. Il annonce ce qu’il va changer.', cmd: 'sudo apt install nginx', mark: 'nginx' },
    { say: 'y pour accepter.', cmd: 'y', mark: '1 upgraded' },
    { say: 'nginx a quitté la liste. Il en reste : à toi.', cmd: 'apt list --upgradable' },
  ], { seat: 'serveur', setup: stock })],
}

const ENV = '/srv/site/secrets.env'
const INTERN = 'bateau'
const weak: Setup = (m, w) => {
  withKey(m, w)
  if (m.device !== 'serveur') return
  user(m, 'stagiaire', 1005)
  setPassword(m, 'stagiaire', INTERN)
  put(m, ENV, 'DB_PASSWORD=Corde-Sourde-88\n', 'www-data', 0o644)
}
/** Un robot, sur Internet, essaie tout dans l'ordre. Renvoie la première chose qui passe, ou ce que la défense a cassé. */
function assault(w: World): string | null {
  const m = server(w)
  const seen = openPorts(w.net, 'serveur').filter((p) => allowed(m, ROBOT, p))
  const [me, client] = [ipOf(w, SELF), '203.0.113.77']
  if (seen.includes(23)) return 'Entré par telnet, port 23 : le mot de passe d’admin passait en clair.'
  if (seen.includes(21)) return 'Entré par FTP, port 21 : même problème, tout passe en clair.'
  if (seen.includes(3306)) return 'La base de données me répond, port 3306. Elle n’a rien à faire sur Internet.'
  if (seen.includes(22) && passwordAllowed(m, 'stagiaire') && knows(m, 'stagiaire', INTERN)) return 'Entré en SSH : stagiaire, mot de passe bateau. Il est dans toutes les listes.'
  if (seen.includes(22) && sshOption(m, 'PermitRootLogin', 'yes') === 'yes') return 'SSH accepte encore root : une seule clé volée, et tout le serveur est à moi.'
  if (!firewallOn(m)) return 'Aucun pare-feu : le prochain service oublié sera ma porte.'
  if (modeOf(m, ENV)! & 0o004) return `Un petit compte me suffit : \`${ENV}\` se lit depuis n’importe lequel.`
  if (!openPorts(w.net, 'serveur').includes(80) || !allowed(m, client, 80)) return 'Attaque bloquée, mais les clients aussi : le site, port 80, ne répond plus.'
  if (!allowed(m, me, 22) || !isOn(m, 'ssh') || !trusts(m, 'admin', readRoot(w.net.hosts!.poste!, '/home/tech/.ssh/id_ed25519.pub'))) return 'Attaque bloquée, mais toi aussi : ton poste n’entre plus en SSH.'
  return null
}
export const durcir: Mission = {
  id: 'durcir',
  title: 'Durcis le serveur',
  boss: true,
  xp: 250,
  server: true,
  build: (seed) => open(office(seed), 21, 22, 23, 80, 3306),
  setup: weak,
  steps: [
    {
      seat: 'serveur',
      say: 'Défi. Ce serveur part sur Internet ce soir. Un robot l’attaquera dans la minute.',
      goal: 'Ferme tout ce qui dépasse, puis attaque-le toi-même. Chaque attaque réussie coûte 5 XP.',
      hints: [
        'Dans l’ordre : services inutiles, SSH, pare-feu, droits des fichiers.',
        'Regarde avec `sudo ss -tlnp`, `cat /etc/ssh/sshd_config`, `sudo ufw status` et `ls -l /srv/site`.',
        'Éteins telnet et vsftpd, SSH sans root ni mot de passe, ufw avec 22 et 80, secrets.env en 600.',
      ],
      expects: 'disk',
      action: 'Lancer l’attaque',
      miss: 5,
      check: (a, w) => (a.kind === 'disk' ? assault(w) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: () => [
        'sudo systemctl disable --now telnet', 'sudo systemctl disable --now vsftpd',
        `sudo nano ${SSHD}`, { path: SSHD, edit: (t) => t.replace('PermitRootLogin yes', 'PermitRootLogin no').replace('PasswordAuthentication yes', 'PasswordAuthentication no') }, 'sudo systemctl restart ssh',
        'sudo ufw allow 22/tcp', 'sudo ufw allow 80/tcp', 'sudo ufw enable', `sudo chmod 600 ${ENV}`,
      ],
    },
    pick({
      say: 'Rien n’est passé. Pourtant, le mot de passe du stagiaire est toujours bateau.',
      goal: 'Pourquoi le robot n’est-il pas entré avec ?',
      among: [['Il ne l’a pas essayé', 'Il l’a essayé : bateau est dans toutes les listes.'], ['Une autre barrière l’a arrêté', null], ['Le compte est verrouillé', 'Sauf si tu l’as fait, il marche encore.']],
      hints: ['Qu’as-tu changé dans sshd_config ?', 'SSH ne demande plus de mot de passe à personne.', 'Une erreur, plusieurs barrières : c’est la défense en profondeur.'],
    }),
  ],
  recap: [
    { term: 'Durcir', text: 'services, SSH, pare-feu, droits' },
    { term: 'En profondeur', text: 'une barrière cède, la suivante tient' },
    { term: 'Trop fermer', text: 'un serveur que personne n’utilise ne sert à rien' },
  ],
  practice: 'sudo apt install lynis && sudo lynis audit system',
  demos: [demo(1309, () => [
    { say: 'Durcir, c’est retirer tout ce qui aide l’attaquant. Je commence par une photo de la situation.', cmd: 'sudo ss -tlnp', mark: '0.0.0.0:23' },
    { say: 'Puis les réglages de SSH. Deux yes me dérangent.', cmd: `cat ${SSHD}`, mark: 'PermitRootLogin yes' },
    { say: 'Puis le pare-feu.', cmd: 'sudo ufw status', mark: 'inactive' },
    { say: 'Enfin les fichiers que tout le monde peut lire. Ce nom-là ne me plaît pas.', cmd: 'find /srv -type f -perm -004', mark: ENV },
    { say: 'Quatre endroits, quatre réflexes. Tu les as tous appris : à toi de jouer.', table: [['Endroit', 'Outil'], ['services', 'systemctl'], ['SSH', 'sshd_config'], ['réseau', 'ufw'], ['fichiers', 'chmod']], front: 'terminal' },
  ], { seat: 'serveur', build: () => open(example(1309), 21, 22, 23, 80, 3306), setup: weak })],
}

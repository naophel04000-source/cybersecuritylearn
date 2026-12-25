import type { Mission, World } from '../engine/mission'
import { deviceById } from '../engine/network'
import type { FileNode, Machine } from '../engine/machine'
import { get } from '../engine/shell/files'
import { diskUse, GIGA } from '../engine/shell/fileCommands'
import { INSTALLED, OFFERED } from '../engine/shell/serverCommands'
import { act, demo, example, find, has, pick, put, shown } from './level'
import { ipOf, office, random } from './office'

const NAMES: Record<string, string> = { nina: 'de Nina', timo: 'de Timo', marc: 'de Marc', lea: 'de Léa', oda: 'd’Oda', accueil: 'de l’accueil' }
/** Un client pose son PC sur l'établi : il rejoint le réseau du bureau. */
function bench(w: World, who: string): World {
  const { gateway } = deviceById(w.net, 'imprimante')
  w.net.devices.push({ id: `pc-${who}`, name: `PC ${NAMES[who]}`, gateway, nics: [{ dev: 'eth0', ip: ipOf(w, 'router').replace(/\d+$/, '201'), prefix: 24, mac: '02:00:5e:00:09:c9', lan: 'bureau' }] })
  return w
}
const pc = (w: World, who: string): Machine => w.net.hosts![`pc-${who}`]!
/** Tout ce qui est dans son dossier est à lui, sous-dossiers compris. */
function own(node: FileNode, owner: string) {
  node.owner = owner
  if (node.type === 'dir') for (const child of Object.values(node.entries)) own(child, owner)
}
/** Prépare le PC d'un client, et lui seul. */
const onPc = (who: string, prepare: (m: Machine, home: string) => void) => (m: Machine) => {
  if (m.device !== `pc-${who}`) return
  prepare(m, m.home)
  own(get(m, 'root', m.home), who)
}
/** Un gros fichier : seule sa taille est vraie. */
function big(m: Machine, path: string, giga: number) {
  put(m, path, '(contenu non lisible)\n', m.user)
  Object.assign(get(m, 'root', path), { size: Math.round(giga * GIGA) })
}
/** Supprimé pour de bon : on cherche par contenu, car renommé ou mal rangé, il peut encore se retrouver. */
const lost = (node: FileNode, text: string): boolean => (node.type === 'dir' ? Object.values(node.entries).every((n) => lost(n, text)) : !node.content.includes(text))
const gone = (name: string) => `${name} a été supprimé par erreur. Recommence le niveau pour le retrouver.`
const percent = (m: Machine) => `${diskUse(m).percent}%`

const INBOX = '/home/tech/Documents/nouveaux'
const letters = (texts: Record<string, string>) => (m: Machine) => {
  if (m.device === 'poste') for (const [name, text] of Object.entries(texts)) put(m, `${INBOX}/${name}.txt`, `${text}\n`, 'tech')
}

export const nouveaux: Mission = {
  id: 'nouveaux-tickets',
  title: 'Par quel ticket commencer ?',
  xp: 80,
  build: (seed) => office(seed),
  setup: letters({
    '1-timo': 'De : Timo\nMa souris est lente depuis lundi.\n',
    '2-lea': 'De : Léa\nLe logiciel de paie ne s’ouvre plus. Toute l’équipe est bloquée.\n',
    '3-marc': 'De : Marc\nJe voudrais un deuxième écran.\n',
    '4-nina': 'De : Nina\nMon PC ne démarre plus. Un camion attend mes papiers à 10 h.\n',
  }),
  steps: [
    find({
      say: 'Quatre [ticket]s ce matin. Un fichier chacun, dans `Documents/nouveaux`.',
      goal: 'Lis-les tous : `cat Documents/nouveaux/*`. Qui parle d’une panne qui bloque toute une équipe ?',
      hints: ['`*` veut dire : tous les fichiers du dossier.', 'Le prénom est écrit après « De : ».', 'Tape `cat Documents/nouveaux/*` : c’est Léa.'],
      solve: () => ['cat Documents/nouveaux/*'],
      value: () => ['Léa', 'lea'],
      wrong: 'Cherche le mot équipe, puis le prénom juste au-dessus.',
    }),
    pick({
      say: 'Deux questions pour trier : combien de personnes sont bloquées, et peuvent-elles attendre ?',
      goal: 'Qui passes-tu juste après Léa ?',
      among: [['Timo, sa souris est lente', 'C’est gênant, mais Timo travaille quand même.'], ['Nina, un camion attend à 10 h', null], ['Marc, il veut un écran', 'Un écran de plus, c’est une demande. Rien n’est en panne.']],
      hints: ['Cherche qui ne peut plus travailler du tout.', 'Un seul ticket donne une heure limite.', 'Nina est bloquée, et le camion n’attendra pas.'],
    }),
    pick({
      who: 'Marc',
      say: 'Mon écran, je le veux ce matin. Je suis le chef, quand même !',
      goal: 'Que réponds-tu à Marc ?',
      among: [['D’accord, je laisse le reste', 'Nina raterait son camion. Et demain, tout le monde serait pressé.'], ['C’est noté, je te dis quand je passe', null], ['Non, ce n’est pas une panne', 'Sa demande est valable. Elle attend son tour, c’est tout.']],
      hints: ['Sa demande compte, mais elle peut attendre.', 'Ce qui énerve, c’est de ne pas savoir.', 'Confirme que c’est noté, et donne un moment.'],
    }),
    pick({
      who: 'Nina',
      say: 'Mon PC, ça marche pas !',
      goal: 'Quelle question lui poses-tu en premier ?',
      among: [['Tu as touché à quoi ?', 'Elle se sentira accusée, et ne te dira plus rien.'], ['Qu’est-ce que tu vois à l’écran ?', null], ['Tu es sûre ?', 'Elle est bloquée. Pars de ce qu’elle voit.']],
      hints: ['« Ça marche pas » ne dit rien de la panne.', 'Demande un fait, jamais une faute.', 'Un message, un écran noir, un bruit : fais-la décrire.'],
    }),
  ],
  recap: [
    { term: 'Impact', text: 'combien de personnes sont bloquées' },
    { term: 'Urgence', text: 'combien de temps elles peuvent attendre' },
    { term: 'Réponse', text: 'chacun sait quand tu passes' },
  ],
  practice: 'cat /etc/*release',
  demos: [demo(1201, () => [
    { say: 'Un [ticket], c’est une demande écrite. Voyons ceux d’hier.', cmd: 'ls Documents/nouveaux', mark: 'cantine.txt' },
    { say: '`*` remplace tous les noms : je lis les deux d’un coup.', cmd: 'cat Documents/nouveaux/*', mark: 'Les trois caisses sont éteintes' },
    { say: 'Je compare : qui est bloqué, et pour combien de temps ?', table: [['Ticket', 'Bloqués', 'Attendre ?'], ['Cantine', 'tout le monde', 'non, midi approche'], ['Oda', 'personne', 'oui']], front: 'terminal' },
    { say: 'La cantine d’abord. Oda reçoit quand même une réponse tout de suite. À toi.' },
  ], { setup: letters({ cantine: 'De : la cantine\nLes trois caisses sont éteintes. On ouvre dans dix minutes !\n', oda: 'De : Oda\nMon clavier est plein de miettes.\n' }) })],
}

const FILM = 'Téléchargements/film-vacances.mp4'
export const disquePlein: Mission = {
  id: 'disque-plein',
  title: 'Plus de place',
  xp: 100,
  build: (seed) => bench(office(seed), 'nina'),
  setup: (m) => onPc('nina', (m, home) => {
    big(m, `${home}/${FILM}`, 33 + (m.root.mode % 2))
    big(m, `${home}/Téléchargements/recette.pdf`, 0.002)
    big(m, `${home}/Images/photos-port.zip`, 2.4)
    put(m, `${home}/Documents/livraisons.csv`, 'heure;camion\n10:00;AB-204\n', 'nina')
  })(m),
  steps: [
    find({
      who: 'Nina',
      say: 'Je ne peux plus rien enregistrer ! Mon PC dit que le disque est plein.',
      goal: 'Va sur son PC, posé sur ton établi. À combien de % est-il plein ? `df -h`',
      seat: 'pc-nina',
      hints: ['df montre la place du disque, -h l’écrit en G.', 'Lis la colonne Uti%.', 'Tape `df -h` et recopie le nombre avant /.'],
      solve: () => ['df -h'],
      value: (w) => [percent(pc(w, 'nina')), percent(pc(w, 'nina')).replace('%', '')],
      wrong: 'Lis la colonne Uti%, sur la ligne qui finit par /.',
    }),
    find({
      say: 'Presque plein. Il faut trouver ce qui prend la place. `du -sh` pèse un dossier.',
      goal: 'Pèse-les tous : `du -sh *`. Lequel est le plus lourd ?',
      seat: 'pc-nina',
      hints: ['G veut dire giga, M méga : mille fois moins.', 'Compare les nombres qui finissent par G.', 'Tape `du -sh *` : c’est Téléchargements.'],
      solve: () => ['du -sh *'],
      value: () => ['Téléchargements', 'telechargements'],
      wrong: 'Cherche le plus grand nombre suivi d’un G.',
    }),
    find({
      say: 'Voilà le dossier. Il reste à trouver le fichier.',
      goal: 'Lequel prend toute la place ? `ls -lh Téléchargements` montre les tailles.',
      seat: 'pc-nina',
      hints: ['-l montre les détails, -h écrit les tailles en G.', 'La taille est juste avant la date.', 'Tape `ls -lh Téléchargements` : c’est film-vacances.mp4.'],
      solve: () => ['ls -lh Téléchargements'],
      value: () => ['film-vacances.mp4', 'film-vacances', FILM],
      wrong: 'Le nom est au bout de la ligne qui a la plus grande taille.',
    }),
    pick({
      say: 'Ce film est à Nina, pas à toi.',
      goal: 'Que fais-tu ?',
      seat: 'pc-nina',
      among: [['Je le supprime, il gêne', 'rm n’a pas de corbeille. Et si c’était la seule copie ?'], ['Je lui demande avant', null], ['Je le mets dans Images', 'C’est le même disque : la place reste prise.']],
      hints: ['Peux-tu savoir si elle en a une copie ?', 'Ce qui est supprimé ici ne revient pas.', 'Une question prend dix secondes. Un film perdu, c’est pour toujours.'],
    }),
    act({
      who: 'Nina',
      say: 'Ce film ? Je l’ai déjà sur ma clé. Tu peux le jeter.',
      goal: 'Supprime-le, puis vérifie la place libre avec `df -h`.',
      seat: 'pc-nina',
      hints: ['`rm` supprime un fichier.', 'Donne-lui le chemin : le dossier, une barre, puis le fichier.', `Tape \`rm ${FILM}\`, puis \`df -h\`.`],
      solve: () => [`rm ${FILM}`, 'df -h'],
      done: (a, w) => (!has(pc(w, 'nina'), `/home/nina/${FILM}`) && shown(a, 'Uti%') ? null : ''),
    }),
  ],
  recap: [
    { term: 'df -h', text: 'la place prise sur le disque' },
    { term: 'du -sh', text: 'le poids de chaque dossier' },
    { term: 'Avant rm', text: 'on demande à qui c’est' },
  ],
  practice: 'df -h / && du -sh ~/* | sort -h',
  demos: [demo(1202, () => [
    { say: 'Marc a la même panne. `df -h` montre si le disque est plein.', cmd: 'df -h', mark: 'Uti%' },
    { say: 'Je pèse chaque dossier. Images dépasse tous les autres.', cmd: 'du -sh *', mark: 'Images' },
    { say: 'Je regarde dedans, avec les tailles.', cmd: 'ls -lh Images', mark: 'copie-2019.zip' },
    { say: 'Je demande à Marc : une vieille copie, déjà rangée ailleurs. Je peux la supprimer.', cmd: 'rm Images/copie-2019.zip' },
    { say: 'Et je vérifie. Le disque respire. À toi, avec le PC de Nina.', cmd: 'df -h', mark: '/dev/sda1' },
  ], { build: () => bench(example(1202), 'marc'), seat: 'pc-marc', setup: onPc('marc', (m, home) => { big(m, `${home}/Images/copie-2019.zip`, 30); put(m, `${home}/Documents/budget.csv`, 'mois;total\n', 'marc') }) })],
}

const PLANNING = 'planning-grue.csv'
const DRIVERS = ['Nina', 'Oda', 'Marc', 'Léa']
const friday = (w: World) => DRIVERS[random(Number(ipOf(w, 'poste').split('.')[3]))(0, 3)]!
export const disparu: Mission = {
  id: 'fichier-disparu',
  title: 'Le fichier disparu',
  xp: 100,
  build: (seed) => bench(office(seed), 'timo'),
  setup: (m, w) => onPc('timo', (m, home) => {
    put(m, `${home}/Images/bateaux/${PLANNING}`, `jour;conduite\nlundi;Timo\nmardi;Timo\nmercredi;Oda\njeudi;Timo\nvendredi;${friday(w)}\n`, 'timo')
    big(m, `${home}/Images/bateaux/cargo.jpg`, 0.004)
    put(m, `${home}/Documents/permis.txt`, 'Permis grue : valable jusqu’en 2028\n', 'timo')
  })(m),
  steps: [
    find({
      who: 'Timo',
      say: 'Mon planning de la grue a disparu ! Il était dans Documents ce matin.',
      goal: 'Cherche-le partout : `find ~ -name "planning*"`. Dans quel dossier est-il ?',
      seat: 'pc-timo',
      hints: ['`~` veut dire : le dossier personnel de Timo.', 'Lis le chemin trouvé, de gauche à droite.', 'Il est dans bateaux, un dossier rangé dans Images.'],
      solve: () => ['find ~ -name "planning*"'],
      value: () => ['bateaux', 'Images/bateaux', '/home/timo/Images/bateaux', '~/Images/bateaux'],
      wrong: 'C’est le nom juste avant planning-grue.csv, dans le chemin.',
    }),
    act({
      say: 'Une souris qui glisse, et le fichier change de dossier. Rien n’est perdu.',
      goal: 'Remets-le dans `Documents`. La commande `mv` déplace un fichier.',
      seat: 'pc-timo',
      hints: ['mv attend deux choses : le fichier, puis où le mettre.', 'Le fichier est `Images/bateaux/planning-grue.csv`.', `Tape \`mv Images/bateaux/${PLANNING} Documents\`.`],
      solve: () => [`mv Images/bateaux/${PLANNING} Documents`],
      done: (_, w) => {
        const m = pc(w, 'timo')
        if (!has(m, `/home/timo/Documents/${PLANNING}`)) return lost(m.root, 'jour;conduite') ? gone(PLANNING) : ''
        return has(m, `/home/timo/Images/bateaux/${PLANNING}`) ? 'Il y en a deux maintenant. Supprime celui de bateaux, sinon Timo se trompera.' : null
      },
    }),
    find({
      say: 'Avant de rendre un PC, on vérifie que c’est le bon fichier.',
      goal: 'Ouvre-le avec `cat`. Qui conduit la grue vendredi ?',
      seat: 'pc-timo',
      hints: ['cat affiche un fichier. Il est maintenant dans Documents.', 'Le prénom est après vendredi.', `Tape \`cat Documents/${PLANNING}\` et lis la dernière ligne.`],
      solve: () => [`cat Documents/${PLANNING}`],
      value: friday,
      wrong: 'Lis la ligne qui commence par vendredi.',
    }),
    pick({
      who: 'Timo',
      say: 'Ouf ! Et si je l’avais supprimé avec `rm` ?',
      goal: 'Que lui réponds-tu ?',
      seat: 'pc-timo',
      among: [['Il serait dans la corbeille', 'rm n’a pas de corbeille : le fichier part pour de bon.'], ['Il faudrait une copie, faite avant', null], ['find l’aurait retrouvé', 'find cherche ce qui existe encore.']],
      hints: ['Le terminal ne garde pas ce qu’on supprime.', 'Que faut-il avoir fait la veille ?', 'Une copie faite avant. On appelle ça une sauvegarde.'],
    }),
  ],
  recap: [
    { term: 'find', text: 'cherche un nom, partout' },
    { term: 'mv', text: 'déplace, et renomme aussi' },
    { term: 'rm', text: 'supprime sans corbeille' },
  ],
  practice: 'find ~ -name "*.txt"',
  demos: [demo(1203, () => [
    { say: 'Marc cherche sa facture. Dans Documents, elle n’y est pas.', cmd: 'ls Documents', mark: 'budget.csv' },
    { say: '`find` fouille tout. `~` : à partir de son dossier. `*` : peu importe la fin du nom.', cmd: 'find ~ -name "facture*"', mark: 'Téléchargements/janvier' },
    { say: 'Je lis le chemin : Téléchargements, puis janvier. Je la déplace.', cmd: 'mv Téléchargements/janvier/facture-12.pdf Documents' },
    { say: 'Aucun message : ça a marché. Je vérifie quand même. À toi.', cmd: 'ls Documents', mark: 'facture-12.pdf' },
  ], { build: () => bench(example(1203), 'marc'), seat: 'pc-marc', setup: onPc('marc', (m, home) => { put(m, `${home}/Documents/budget.csv`, 'mois;total\n', 'marc'); put(m, `${home}/Téléchargements/janvier/facture-12.pdf`, '%PDF-1.7\n', 'marc') }) })],
}

/** Un programme qui tourne en rond, au milieu d'autres bien sages. */
function busy(m: Machine, name: string, pid: number) {
  m.procs = [
    { pid: 1204, user: m.user, cpu: 0.7, mem: 3.1, cmd: 'gnome-shell' },
    { pid: 1311, user: m.user, cpu: 1.4, mem: 6.2, cmd: 'firefox' },
    { pid, user: m.user, cpu: 98.6, mem: 22.4, cmd: name },
  ]
}
const stuck = (m: Machine) => m.procs?.find((p) => p.cpu > 90)
const SHEET = 'tableur budget-2026.ods'
export const fige: Mission = {
  id: 'programme-fige',
  title: 'Ça ne répond plus',
  xp: 100,
  build: (seed) => bench(office(seed), 'marc'),
  setup: (m, w) => onPc('marc', (m, home) => {
    busy(m, SHEET, 2000 + Number(ipOf(w, 'poste').split('.')[3]) * 7)
    put(m, `${home}/Documents/budget-2026.ods`, 'budget enregistré à midi\n', 'marc')
    put(m, `${home}/.tableur-secours/budget-2026.ods`, 'budget copié à 12 h 10\n', 'marc')
  })(m),
  steps: [
    find({
      who: 'Marc',
      say: 'Mon tableur ne répond plus, et mon PC souffle très fort.',
      goal: '`ps aux` liste les programmes. Quel numéro (PID) a celui qui prend tout le processeur ?',
      seat: 'pc-marc',
      hints: ['La colonne %CPU dit combien chacun travaille.', 'Cherche un nombre proche de 100.', 'Tape `ps aux` : c’est la ligne du tableur, colonne PID.'],
      solve: () => ['ps aux'],
      value: (w) => String(stuck(pc(w, 'marc'))!.pid),
      wrong: 'Trouve la ligne avec le plus grand %CPU, puis lis la colonne PID.',
    }),
    pick({
      say: 'Un programme arrêté de force perd tout ce qui n’est pas enregistré.',
      goal: 'Que fais-tu avant de l’arrêter ?',
      seat: 'pc-marc',
      among: [['Rien, ça presse', 'Marc perdrait son travail sans avoir été prévenu.'], ['Je préviens Marc', null], ['Je débranche le PC', 'Pire : tous ses programmes perdraient leur travail, pas un seul.']],
      hints: ['À qui est ce travail ?', 'Il peut encore te dire quand il a enregistré.', 'Préviens Marc : c’est à lui de choisir.'],
    }),
    act({
      who: 'Marc',
      say: 'Vas-y, j’avais enregistré à midi.',
      goal: 'Arrête-le : `kill`, suivi de son numéro.',
      seat: 'pc-marc',
      hints: ['kill arrête un programme, désigné par son PID.', 'Relis le numéro avec `ps aux`.', 'Tape kill, un espace, puis le PID du tableur.'],
      solve: (w) => [`kill ${stuck(pc(w, 'marc'))!.pid}`],
      done: (_, w) => (stuck(pc(w, 'marc')) ? (pc(w, 'marc').procs!.length < 3 ? 'Raté : ce programme allait bien. Vise celui qui dépasse 90 %.' : '') : null),
    }),
    act({
      say: 'Le ventilateur ralentit. C’est bon signe, mais on vérifie.',
      goal: 'Relance `ps aux` : plus rien ne doit prendre tout le processeur.',
      seat: 'pc-marc',
      hints: ['La même commande qu’au début.', 'Compare la colonne %CPU.', 'Tape `ps aux`.'],
      solve: () => ['ps aux'],
      done: (a) => (shown(a, '%CPU') ? null : ''),
    }),
    find({
      who: 'Marc',
      say: 'Et mes dix dernières minutes de travail ?',
      goal: 'Le tableur garde une copie dans un dossier caché. `ls -a` montre tout : quel est son nom ?',
      seat: 'pc-marc',
      hints: ['Un nom caché commence par un point.', 'Cherche le mot tableur dans la liste.', 'Tape `ls -a` : c’est .tableur-secours.'],
      solve: () => ['ls -a'],
      value: () => ['.tableur-secours', 'tableur-secours'],
      wrong: 'Son nom commence par un point, puis tableur.',
    }),
  ],
  recap: [
    { term: 'ps aux', text: 'liste les programmes en marche' },
    { term: 'kill', text: 'arrête celui dont tu donnes le PID' },
    { term: 'ls -a', text: 'montre aussi les noms cachés' },
  ],
  practice: 'ps aux --sort=-%cpu | head -n 5',
  demos: [demo(1204, () => [
    { say: 'Le PC de Nina rame. `ps aux` montre tout ce qui tourne.', cmd: 'ps aux', mark: '%CPU' },
    { say: '%CPU : la part du processeur. Le lecteur vidéo prend tout, à lui seul.', mark: '98.6' },
    { say: 'Je préviens Nina, puis je l’arrête avec son numéro, le PID.', cmd: 'kill 3120' },
    { say: 'Je relis la liste : il n’y est plus. À toi.', cmd: 'ps aux', mark: 'firefox', table: [['Colonne', 'Ce qu’elle dit'], ['PID', 'le numéro du programme'], ['%CPU', 'le processeur qu’il prend']] },
  ], { build: () => bench(example(1204), 'nina'), seat: 'pc-nina', setup: onPc('nina', (m) => busy(m, 'lecteur-video quai.mp4', 3120)) })],
}

const FAKE = 'vlc-gratuit-setup.deb'
/** Le magasin d'Ubuntu : ce qui est installé, et ce qu'on peut prendre. */
function store(m: Machine) {
  put(m, INSTALLED, 'bash 5.2.21\nfirefox 134.0\nnano 7.2\n', 'root')
  put(m, OFFERED, 'bash 5.2.21\nfirefox 134.0\nnano 7.2\nvlc 3.0.20\ngimp 2.10.36\n', 'root')
}
export const logiciel: Mission = {
  id: 'bon-logiciel',
  title: 'Installer, mais d’où ?',
  xp: 110,
  build: (seed) => bench(office(seed), 'lea'),
  setup: (m) => onPc('lea', (m, home) => {
    store(m)
    put(m, `${home}/Téléchargements/${FAKE}`, 'programme inconnu\n', 'lea')
    put(m, `${home}/Téléchargements/formation-paie.mp4`, '(vidéo)\n', 'lea')
  })(m),
  steps: [
    pick({
      who: 'Léa',
      say: 'Je dois lire une vidéo. J’ai trouvé VLC sur vlc-gratuit.example. Je l’installe ?',
      goal: 'Que lui réponds-tu ?',
      among: [['Oui, c’est gratuit', 'Ce site n’est pas celui de VLC. Un faux installe souvent autre chose avec.'], ['Non, je le prends à la source officielle', null], ['Oui, si l’antivirus ne dit rien', 'Un antivirus rate les pièges récents. La source compte davantage.']],
      hints: ['Qui a fabriqué ce site ?', 'N’importe qui peut mettre VLC dans un nom de site.', 'Le même logiciel existe dans le magasin d’Ubuntu, vérifié.'],
    }),
    act({
      say: '`apt` prend les logiciels dans le magasin vérifié d’Ubuntu. `sudo` donne les droits d’administrateur.',
      goal: 'Installe VLC sur son PC : `sudo apt install vlc`.',
      seat: 'pc-lea',
      hints: ['Installer change le PC entier : il faut sudo.', 'À la question `[Y/n]`, réponds y.', 'Tape `sudo apt install vlc`, puis y.'],
      solve: () => ['sudo apt install vlc', 'y'],
      done: (_, w) => (/^vlc /m.test(readStore(pc(w, 'lea'))) ? null : ''),
    }),
    find({
      say: 'Une installation se vérifie, elle aussi.',
      goal: 'Quelle version a-t-elle ? `apt list --installed | grep vlc` ne garde que la ligne de VLC.',
      seat: 'pc-lea',
      hints: ['grep garde les lignes qui contiennent un mot.', 'La version est faite de trois nombres.', 'Tape `apt list --installed | grep vlc` : c’est 3.0.20.'],
      solve: () => ['apt list --installed | grep vlc'],
      value: () => '3.0.20',
      wrong: 'Recopie les trois nombres séparés par des points.',
    }),
    act({
      say: 'Léa avait déjà téléchargé l’autre VLC, sans l’ouvrir. Il ne doit pas traîner.',
      goal: 'Trouve-le dans `Téléchargements`, puis supprime-le.',
      seat: 'pc-lea',
      hints: ['ls montre le dossier, rm supprime un fichier.', 'Son nom contient gratuit.', `Tape \`rm Téléchargements/${FAKE}\`.`],
      solve: () => ['ls Téléchargements', `rm Téléchargements/${FAKE}`],
      done: (_, w) => (has(pc(w, 'lea'), `/home/lea/Téléchargements/${FAKE}`) ? '' : null),
    }),
  ],
  recap: [
    { term: 'apt', text: 'installe depuis un magasin vérifié' },
    { term: 'sudo', text: 'agit en administrateur : à utiliser peu' },
    { term: 'Source', text: 'on la choisit avant le logiciel' },
  ],
  practice: 'sudo apt install vlc',
  demos: [demo(1205, () => [
    { say: 'Oda veut retoucher une photo. Je ne cherche pas sur le web : je demande au magasin d’Ubuntu.', cmd: 'apt install gimp', fails: true, mark: 'sudo' },
    { say: 'Refusé : installer change tout le PC. `sudo` donne ce droit, pour une commande.', cmd: 'sudo apt install gimp', mark: 'gimp' },
    { say: 'Il me montre ce qu’il va faire. Je lis, puis j’accepte.', cmd: 'y', mark: 'Setting up gimp' },
    { say: 'Je vérifie : il est là, avec sa version. À toi.', cmd: 'apt list --installed | grep gimp', mark: '2.10.36' },
  ], { build: () => bench(example(1205), 'oda'), seat: 'pc-oda', setup: onPc('oda', store) })],
}
function readStore(m: Machine) {
  const node = get(m, 'root', INSTALLED)
  return node.type === 'file' ? node.content : ''
}

const METEO = '203.0.113.20'
const unplug = (w: World, who: string) => {
  deviceById(w.net, `pc-${who}`).unplugged = true
  return w
}
export const cable: Mission = {
  id: 'cable',
  title: 'Plus rien depuis ce matin',
  xp: 110,
  build: (seed, step) => (step < 3 ? unplug(bench(office(seed), 'oda'), 'oda') : bench(office(seed), 'oda')),
  steps: [
    find({
      who: 'Oda',
      say: 'Plus d’Internet, depuis que j’ai changé mon PC de place.',
      goal: 'Sur son PC, tape `ip a`. Que dit la ligne de eth0, après state ?',
      seat: 'pc-oda',
      hints: ['eth0, c’est la prise du câble réseau.', 'state veut dire état. Lis le mot suivant.', 'Tape `ip a` : le mot est DOWN.'],
      solve: () => ['ip a'],
      value: () => 'DOWN',
      wrong: 'C’est le dernier mot de la ligne eth0.',
    }),
    pick({
      say: 'DOWN : cette prise ne reçoit aucun signal.',
      goal: 'Que regardes-tu en premier ?',
      seat: 'pc-oda',
      among: [['Le site qu’elle veut ouvrir', 'Sans signal, aucun site ne s’ouvrira. Commence au plus près.'], ['Le câble', null], ['Son mot de passe', 'Aucun mot de passe ne sert ici. Il n’y a pas de signal.']],
      hints: ['Pars de ce qui est le plus proche du PC.', 'Oda a déplacé son PC ce matin.', 'Pas de signal dans la prise : regarde le câble.'],
    }),
    {
      say: 'Côté PC, il est bien enfoncé. Mais un câble a deux bouts.',
      goal: 'Lève-toi et va voir l’autre bout : le [switch].',
      expects: 'look',
      visit: 'switch',
      hints: ['Le bouton « Se lever » est en bas à droite.', 'Le switch est au rez-de-chaussée, au milieu.', 'Clique sur le switch : ton personnage y va seul.'],
      check: (a) => (a.kind === 'look' && a.device !== 'switch' ? 'Ce n’est pas le switch. Il est au milieu, avec des prises jaunes.' : null),
      solution: () => ({ kind: 'look', device: 'switch' }),
    },
    act({
      say: 'Il était débranché ! Tu le remets : un petit clic, une lumière verte.',
      goal: `Retourne sur son PC et vérifie avec un site : \`ping ${METEO}\`, la météo du port.`,
      seat: 'pc-oda',
      hints: ['Le PC d’Oda est toujours sur l’établi.', 'Trois réponses : la panne est finie.', `Tape \`ping ${METEO}\` sur le PC d’Oda.`],
      solve: () => [`ping ${METEO}`],
      done: (a) => (shown(a, '3 received') ? null : ''),
    }),
    pick({
      who: 'Oda',
      say: 'Ça remarche ! C’était quoi ?',
      goal: 'Qu’écris-tu dans le [ticket] ?',
      seat: 'pc-oda',
      among: [['« Réglé »', 'Dans six mois, même panne : personne ne saura quoi faire.'], ['« Câble débranché côté switch, après un déménagement »', null], ['« Oda a mal rebranché son PC »', 'Un ticket décrit une panne, jamais une faute.']],
      hints: ['Quelqu’un relira ce ticket un jour.', 'Il doit y trouver la cause et le geste.', 'Écris ce qui était cassé, et pourquoi.'],
    }),
  ],
  recap: [
    { term: 'state DOWN', text: 'aucun signal : regarde le câble' },
    { term: 'Méthode', text: 'du plus proche au plus loin' },
    { term: 'Ticket', text: 'la cause, puis la solution' },
  ],
  practice: 'ip link',
  demos: [demo(1206, () => [
    { say: 'Le PC de Léa n’ouvre aucun site. Je commence toujours par le plus proche : sa prise.', cmd: 'ip a', mark: 'state UP' },
    { say: 'UP : le câble est bon, et il a une adresse. Si je lisais DOWN, je suivrais le câble.', mark: 'inet 192.168' },
    { say: 'Un pas plus loin : un site répond-il ?', cmd: `ping ${METEO}`, mark: '3 received' },
    { say: 'Oui. Le réseau va bien : la panne est dans son navigateur. À toi.', table: [['Je teste', 'Avec'], ['le câble', 'ip a'], ['un site', 'ping']], front: 'terminal' },
  ], { build: () => bench(example(1206), 'lea'), seat: 'pc-lea' })],
}

export const oubli: Mission = {
  id: 'mot-de-passe-oublie',
  title: 'C’est Léa, vite !',
  xp: 110,
  build: (seed) => bench(office(seed), 'lea'),
  steps: [
    pick({
      say: 'Le téléphone sonne, numéro masqué : « C’est Léa. Change mon mot de passe, vite ! »',
      goal: 'Que fais-tu ?',
      among: [['Je le change tout de suite', 'Une voix et un prénom ne prouvent rien. C’est la ruse la plus courante.'], ['Je rappelle Léa à son numéro habituel', null], ['Je lui demande son ancien mot de passe', 'Un mot de passe ne se demande jamais, même pour vérifier.']],
      hints: ['Es-tu sûr que c’est elle ?', 'Le numéro est masqué, et on te presse.', 'Raccroche, puis appelle le numéro que tu connais déjà.'],
    }),
    act({
      who: 'Léa',
      say: 'Oui, c’était bien moi ! J’appelais du téléphone du quai.',
      goal: 'Choisis-lui un nouveau mot de passe, sur son PC : `sudo passwd lea`.',
      seat: 'pc-lea',
      hints: ['Le mot de passe reste invisible pendant que tu l’écris.', 'Il faut l’écrire deux fois, à l’identique.', 'Tape `sudo passwd lea`, puis deux fois le même mot de passe.'],
      solve: () => ['sudo passwd lea', 'mouette-tasse-radio', 'mouette-tasse-radio'],
      done: (a) => (shown(a, 'updated successfully') ? null : ''),
    }),
    pick({
      say: 'Reste à lui donner ce mot de passe.',
      goal: 'Comment fais-tu ?',
      among: [['Par mail', 'Elle ne peut plus l’ouvrir. Et il y resterait écrit pour toujours.'], ['En personne, et elle le change aussitôt', null], ['Sur un papier, sous son clavier', 'C’est le premier endroit où l’on regarde.']],
      hints: ['Le moins de monde possible doit le voir.', 'Toi non plus, tu ne dois pas le connaître longtemps.', 'De vive voix, puis elle en choisit un autre.'],
    }),
    pick({
      say: 'Nouvel appel, pour toi : « Ici le support de Quai 9. Il me faut ton mot de passe. »',
      goal: 'Que fais-tu ?',
      among: [['Je le donne, c’est un collègue', 'Le support, c’est toi ! Et un vrai technicien n’en a jamais besoin.'], ['Je raccroche, et je préviens Inès', null], ['J’en donne un faux', 'Tu gagnes une minute, mais personne n’est prévenu.']],
      hints: ['Qui est le support, ici ?', 'D’autres collègues vont recevoir le même appel.', 'Raccroche, puis préviens : l’équipe se méfiera.'],
    }),
  ],
  recap: [
    { term: 'Vérifier', text: 'rappeler un numéro déjà connu' },
    { term: 'sudo passwd', text: 'en crée un nouveau, sans voir l’ancien' },
    { term: 'Mot de passe', text: 'personne n’a à te le demander' },
  ],
  practice: 'passwd',
  demos: [demo(1207, () => [
    { say: 'Marc a oublié son mot de passe. Il est devant moi : je sais que c’est lui.' },
    { say: 'Je ne peux pas lire l’ancien. Je peux seulement en mettre un nouveau.', cmd: 'sudo passwd marc' },
    { say: 'Rien ne s’affiche quand je tape. C’est voulu : personne ne le lit par-dessus mon épaule.', cmd: 'ancre-lente-soir' },
    { say: 'Une seconde fois, pour éviter une faute de frappe.', cmd: 'ancre-lente-soir', mark: 'updated successfully' },
    { say: 'Marc le changera dès qu’il sera assis. Au téléphone, c’est plus délicat. À toi.' },
  ], { build: () => bench(example(1207), 'marc'), seat: 'pc-marc' })],
}

const ORDER = 'commande-mardi.csv'
const VIDEO = 'Images/videos/quai-2024.mp4'
const desk = (w: World) => pc(w, 'accueil')
export const matinee: Mission = {
  id: 'matinee',
  title: 'Une matinée au support',
  boss: true,
  xp: 200,
  build: (seed) => bench(office(seed), 'accueil'),
  setup: (m, w) => onPc('accueil', (m, home) => {
    put(m, `${home}/tickets.txt`, `1. Impossible d’enregistrer : disque plein. Les vieilles vidéos, on peut les jeter.\n2. ${ORDER} a disparu. Il doit être dans Documents.\n3. Le PC souffle : un programme ne répond plus.\n`, 'accueil')
    big(m, `${home}/${VIDEO}`, 36)
    big(m, `${home}/Images/logo.png`, 0.001)
    put(m, `${home}/Téléchargements/divers/${ORDER}`, 'article;nombre\ncafé;12\n', 'accueil')
    put(m, `${home}/Documents/visiteurs.csv`, 'heure;nom\n', 'accueil')
    busy(m, 'agenda --synchro', 2100 + Number(ipOf(w, 'poste').split('.')[3]) * 5)
  })(m),
  steps: [
    act({
      say: 'Défi. Trois tickets, un seul PC : celui de l’accueil. Cette fois, je te laisse faire.',
      goal: 'Va au PC de l’accueil. Lis `tickets.txt`, règle les trois pannes, puis termine par `df -h`.',
      seat: 'pc-accueil',
      hints: [
        'Un ticket à la fois. Tu as déjà réparé chacune de ces pannes.',
        'Disque : `du -sh *`. Fichier : `find ~ -name "commande*"`. Programme : `ps aux`.',
        `Supprime ${VIDEO}, déplace ${ORDER} de Téléchargements/divers vers Documents, puis kill le programme à 98 %.`,
      ],
      solve: (w) => ['cat tickets.txt', 'du -sh *', `rm ${VIDEO}`, 'find ~ -name "commande*"', `mv Téléchargements/divers/${ORDER} Documents`, 'ps aux', `kill ${stuck(desk(w))!.pid}`, 'df -h'],
      done: (a, w) => {
        const m = desk(w)
        // Dit tout de suite : sinon le joueur chercherait un fichier qui n'existe plus.
        if (lost(m.root, 'article;nombre')) return gone(ORDER)
        if (!/^\s*df\b/.test(a.cmd)) return ''
        if (diskUse(m).percent > 80) return 'Le disque est encore presque plein.'
        if (!has(m, `/home/accueil/Documents/${ORDER}`)) return `Le disque va mieux. Mais ${ORDER} n’est toujours pas dans Documents.`
        return stuck(m) ? 'Un programme prend encore tout le processeur.' : null
      },
    }),
    pick({
      say: 'Trois pannes réglées avant midi ! Il reste à fermer les tickets.',
      goal: 'Qu’écris-tu dans chacun ?',
      among: [['Rien, c’est réglé', 'La prochaine personne repartira de zéro.'], ['La cause, et ce que tu as fait', null], ['Le nom du responsable', 'Un ticket décrit une panne, jamais une faute.']],
      hints: ['Pense à celui qui aura la même panne demain.', 'Il voudra savoir pourquoi, et comment.', 'La cause, puis la solution.'],
    }),
    pick({
      say: 'Le mois prochain, ce disque sera de nouveau plein.',
      goal: 'Que proposes-tu ?',
      among: [['Revenir le vider chaque mois', 'Tu soignes toujours le même mal, sans toucher à la cause.'], ['Ranger les vidéos sur le serveur', null], ['Interdire les vidéos', 'L’accueil en a besoin. Il faut une place, pas une punition.']],
      hints: ['Cherche ce qui remplit le disque.', 'Une autre machine a plus de place.', 'Les vidéos vont sur le serveur : la panne ne revient plus.'],
    }),
  ],
  recap: [
    { term: 'Une à la fois', text: 'je répare, je vérifie, je passe à la suite' },
    { term: 'Fermer', text: 'la cause et la solution, écrites' },
    { term: 'Cause', text: 'la même panne deux fois : on change quelque chose' },
  ],
  practice: 'df -h && ps aux | head',
  demos: [demo(1208, () => [
    { say: 'Avant le défi, ma façon de faire. Je lis tout, sans rien toucher.', cmd: 'cat tickets.txt', mark: '2.' },
    { say: 'Je règle le premier : ce programme bloque tout le reste.', cmd: 'ps aux', mark: '98.6' },
    { say: 'Réparé, vérifié. Seulement alors, je passe au suivant.', cmd: 'kill 2650' },
    { say: 'Le second : une photo perdue. Je la cherche.', cmd: 'find ~ -name "quai*"', mark: 'quai-nord.jpg' },
    { say: 'À toi. Tu as trois pannes, et tout le temps qu’il faut.', table: [['Panne', 'Je cherche avec'], ['disque plein', 'df, puis du'], ['fichier perdu', 'find'], ['PC lent', 'ps aux']], front: 'terminal' },
  ], { build: () => bench(example(1208), 'timo'), seat: 'pc-timo', setup: onPc('timo', (m, home) => {
    put(m, `${home}/tickets.txt`, '1. Le PC ne répond presque plus.\n2. La photo du quai nord a disparu.\n', 'timo')
    put(m, `${home}/Téléchargements/quai-nord.jpg`, '(photo)\n', 'timo')
    busy(m, 'jeu-de-cartes', 2650)
  }) })],
}

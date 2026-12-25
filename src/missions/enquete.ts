import type { Mission, World } from '../engine/mission'
import type { Machine } from '../engine/machine'
import { sha256 } from '../engine/crypto'
import { allowed, knows, openPorts, passwordAllowed, readRoot, setPassword, trusts } from '../engine/host'
import { get, list } from '../engine/shell/files'
import { act, demo, find, has, modeOf, onServer, pick, put, rules, server, shown, user, withKey, type Setup } from './level'
import { at, auth, AUTH, burst, clock, dice, entered, foes, hourOf, inside, linesOf, ran, WEB, web, type Hit, type Shot } from './logs'
import { ipOf, office, SELF } from './office'

/** Blue Team, dernière partie : du premier mail suspect au rapport d'incident. */
const MAILS = '/home/tech/mails'
const STAFF = ['lea', 'nina', 'timo'] as const
const poste = (w: World) => w.net.hosts!.poste!
const onDesk = (prepare: (m: Machine, w: World) => void): Setup => (m, w) => { if (m.device === 'poste') prepare(m, w) }
const one = <T,>(w: World, among: readonly T[]) => among[dice(w)(0, among.length - 1)]!
/** Domaines réservés aux exemples : aucun ne peut exister sur Internet. */
const bait = (w: World) => one(w, ['quai9-compte.example', 'quai9-paie.example', 'quai9-acces.example'])
const trap = (w: World) => one(w, ['verif-session.example', 'espace-agent.example', 'connexion-rh.example'])
const mail = (m: Machine, name: string, from: string, subject: string, body: string, trace = '') =>
  put(m, `${MAILS}/${name}.eml`, `${trace}From: ${from}\nTo: Léa <lea@quai9.example>\nSubject: ${subject}\n\n${body}\n`, 'tech')

const lateMail = onDesk((m, w) => {
  mail(m, 'planning', 'Oda Merrin <oda@quai9.example>', 'Planning de la semaine', 'Bonjour, le planning est affiché en salle de pause. Bonne semaine.')
  mail(m, 'urgent', `Direction Quai 9 <direction@${bait(w)}>`, 'URGENT : votre compte ferme dans 30 minutes', `Reconnectez-vous tout de suite, sinon votre paie sera bloquée.\n<a href="http://quai9.example.${trap(w)}/paie">https://quai9.example</a>\nN'en parlez à personne.`)
  mail(m, 'colis', 'Livraisons <info@colis-du-port.example>', 'Colis en attente', 'Payez 1,99 euro pour recevoir votre colis.')
})
export const fauxMail: Mission = {
  id: 'faux-mail',
  title: 'Le mail trop pressé',
  xp: 100,
  build: (seed) => office(seed),
  setup: lateMail,
  steps: [
    find({
      seat: 'poste',
      say: 'Léa hésite devant ce mail. Le nom affiché se choisit librement, alors lis l’adresse.',
      goal: 'Quel [domaine] suit le @ de l’expéditeur ? `cat ~/mails/urgent.eml`',
      hints: ['La ligne From donne le nom, puis l’adresse entre < et >.', 'Tout ce qui suit le @, sans le signe >.', 'Tape `cat ~/mails/urgent.eml` et recopie la fin de la ligne From.'],
      solve: () => [`cat ${MAILS}/urgent.eml`],
      value: (w) => [bait(w), `direction@${bait(w)}`],
      wrong: 'Ligne From, juste après le @.',
    }),
    pick({
      say: 'Notre domaine est quai9.example. Celui du mail lui ressemble, avec un mot en plus.',
      goal: 'Qui a pu le déposer ?',
      among: [['Seulement Quai 9', 'Un domaine avec un tiret est un autre domaine. Il est libre pour tout le monde.'], ['N’importe qui', null], ['Seulement Léa', 'Léa reçoit le mail, elle n’a rien déposé.']],
      hints: ['Un domaine s’achète en cinq minutes.', 'Rien n’oblige à prouver qu’on travaille chez nous.', 'N’importe qui : un tiret suffit pour créer un autre domaine.'],
    }),
    find({
      seat: 'poste',
      say: 'Le lien affiche notre site, mais href dit où il mène. Un domaine se lit par la fin.',
      goal: 'À quel domaine mène-t-il ? Garde ses deux derniers morceaux, juste avant `/paie`.',
      hints: ['Regarde entre les guillemets, après href=.', 'Ce qui est à gauche ne prouve rien : seule la fin compte.', 'Tape `grep \'href\' ~/mails/urgent.eml` : c’est le mot collé à .example/paie.'],
      solve: () => [`grep 'href' ${MAILS}/urgent.eml`],
      value: (w) => [trap(w), `quai9.example.${trap(w)}`],
      wrong: (v) => (v.includes('quai9.example') ? 'C’est ce qu’il veut te faire croire. Lis la fin de l’adresse, juste avant /paie.' : 'Dans href, les deux derniers morceaux avant /paie.'),
    }),
    pick({
      say: 'Trente minutes, la paie bloquée, et « n’en parlez à personne ».',
      goal: 'À quoi servent ces phrases ?',
      among: [['À t’empêcher de réfléchir', null], ['À te rendre service', 'Un vrai service ne te demande jamais de garder le secret.'], ['À passer l’antispam', 'Au contraire : les filtres connaissent bien ces mots.']],
      hints: ['Que fait-on quand on a peur ?', 'La pression remplace la preuve.', 'Peur, urgence, secret : tout pour cliquer avant de réfléchir.'],
    }),
    find({
      seat: 'poste',
      say: 'Trois mails attendent. Un seul vient de notre domaine.',
      goal: 'Lequel ? `grep \'From\' ~/mails/*`',
      hints: ['grep écrit le nom du fichier au début de chaque ligne.', 'Cherche @quai9.example, sans rien après.', 'Tape `grep \'From\' ~/mails/*` : c’est planning.eml.'],
      solve: () => [`grep 'From' ${MAILS}/*`],
      value: () => ['planning.eml', 'planning', 'mails/planning.eml', `${MAILS}/planning.eml`],
      wrong: 'Le bon finit par @quai9.example, exactement.',
    }),
    pick({
      say: 'C’est du [hameçonnage]. D’autres collègues ont sûrement reçu le même.',
      goal: 'Que doit faire Léa ?',
      among: [['Répondre pour vérifier', 'Elle écrirait à l’escroc, et lui dirait que son adresse marche.'], ['Le supprimer sans rien dire', 'Elle serait protégée, mais pas les autres.'], ['Le signaler, sans cliquer', null]],
      hints: ['Pense à ceux qui l’ont reçu aussi.', 'L’équipe sécurité peut bloquer le domaine pour tous.', 'Signaler sans cliquer : une personne prudente protège tout le bureau.'],
    }),
  ],
  recap: [
    { term: 'Adresse', text: 'le nom affiché ne prouve rien' },
    { term: 'Lien', text: 'le domaine se lit par la fin' },
    { term: 'Urgence', text: 'plus on te presse, plus tu ralentis' },
  ],
  practice: 'grep -i "^From" message.eml',
  demos: [demo(1501, () => [
    { say: 'Un mail enregistré est un simple texte. Je le lis sans rien ouvrir d’autre.', cmd: 'cat ~/mails/prix.eml', mark: 'Port de Loisirs' },
    { say: 'Le nom inspire confiance. L’adresse, elle, vient d’ailleurs.', mark: 'jeu@cadeaux-gratuits.example', front: 'terminal' },
    { say: 'Le lien affiche une adresse, mais href en contient une autre.', cmd: 'grep \'href\' ~/mails/prix.eml', mark: 'gagnant.example/lot' },
    { say: 'Je lis un domaine par la fin. Tout ce qui est à gauche se choisit librement.', table: [['Morceau', 'Valeur'], ['port-loisirs.example.', 'décor'], ['gagnant.example', 'le vrai domaine'], ['/lot', 'la page']], front: 'terminal' },
    { say: 'Adresse étrangère, lien menteur, et on me presse. Je signale, sans cliquer. À toi.' },
  ], { setup: onDesk((m) => mail(m, 'prix', 'Port de Loisirs <jeu@cadeaux-gratuits.example>', 'Vous avez gagné !', 'Plus que 10 minutes pour recevoir votre lot.\n<a href="http://port-loisirs.example.gagnant.example/lot">https://port-loisirs.example</a>')) })],
}

const OURS = '203.0.113.2'
const trace = (from: string, ip: string, results: string) => `Received: from ${from} (${ip}) by mail.quai9.example; Mon, 12 Jan 2026 08:47:12 +0100\nAuthentication-Results: mail.quai9.example; ${results}\n`
const forged = (w: World) => trace('serveur-loue.example', foes(w)[1], 'spf=fail smtp.mailfrom=quai9.example; dkim=none; dmarc=fail (p=none) header.from=quai9.example')
const headers = onDesk((m, w) => {
  mail(m, 'virement', 'Direction Quai 9 <direction@quai9.example>', 'Virement à faire ce matin', 'Merci de payer cette facture avant midi. Je suis en réunion, ne m’appelez pas.', forged(w))
  mail(m, 'planning', 'Oda Merrin <oda@quai9.example>', 'Planning de la semaine', 'Le planning est affiché en salle de pause.', trace('mail.quai9.example', OURS, 'spf=pass smtp.mailfrom=quai9.example; dkim=pass header.d=quai9.example; dmarc=pass (p=none) header.from=quai9.example'))
  mail(m, 'compte', `Support <aide@${bait(w)}>`, 'Vérifiez votre compte', 'Votre compte doit être vérifié.', trace(`mail.${bait(w)}`, foes(w)[2], `spf=pass smtp.mailfrom=${bait(w)}; dkim=pass header.d=${bait(w)}; dmarc=pass (p=reject) header.from=${bait(w)}`))
})
export const enveloppe: Mission = {
  id: 'enveloppe',
  title: 'L’enveloppe du mail',
  xp: 150,
  build: (seed) => office(seed),
  setup: headers,
  steps: [
    find({
      seat: 'poste',
      say: 'Cette fois, l’adresse est la nôtre. Mais From s’écrit à la main, comme au dos d’une enveloppe.',
      goal: 'Notre serveur a noté d’où il vient. Quelle adresse IP ? `grep \'Received\' ~/mails/virement.eml`',
      hints: ['Received : le cachet de la poste.', 'L’adresse est entre parenthèses.', 'Tape `grep \'Received\' ~/mails/virement.eml` et recopie les quatre nombres.'],
      solve: () => [`grep 'Received' ${MAILS}/virement.eml`],
      value: (w) => foes(w)[1],
      wrong: 'Ligne Received, entre parenthèses.',
    }),
    find({
      seat: 'poste',
      say: 'Compare avec un vrai mail d’Oda.',
      goal: 'De quelle adresse partent nos mails ? Lis la même ligne dans `~/mails/planning.eml`.',
      hints: ['La même commande, avec un autre fichier.', 'Encore entre parenthèses.', 'Tape `grep \'Received\' ~/mails/planning.eml`.'],
      solve: () => [`grep 'Received' ${MAILS}/planning.eml`],
      value: () => OURS,
      wrong: 'Ligne Received de planning.eml, entre parenthèses.',
    }),
    find({
      seat: 'poste',
      say: '[SPF] : notre domaine publie la liste des serveurs qui ont le droit d’écrire en son nom.',
      goal: 'Que donne ce contrôle, écrit après spf= ? `grep \'spf\' ~/mails/virement.eml`',
      hints: ['L’adresse du mail est-elle dans notre liste ?', 'pass : réussi. fail : raté.', 'Tape `grep \'spf\' ~/mails/virement.eml` : c’est fail.'],
      solve: () => [`grep 'spf' ${MAILS}/virement.eml`],
      value: () => ['fail', 'spf=fail'],
      wrong: 'Le mot collé à spf=.',
    }),
    pick({
      say: '[DKIM] : nos serveurs signent chaque mail. Celui-ci dit dkim=none.',
      goal: 'Que faut-il comprendre ?',
      among: [['La signature est fausse', 'Une fausse signature donnerait dkim=fail.'], ['Il n’y a aucune signature', null], ['Le mail est chiffré', 'DKIM signe, il ne cache rien.']],
      hints: ['none, en anglais : aucun.', 'Compare avec le mail d’Oda, qui dit pass.', 'Aucune signature : nos vrais mails en ont toujours une.'],
    }),
    pick({
      say: '[DMARC] dit quoi faire d’un mail raté. Notre règle est p=none : le noter, puis le livrer.',
      goal: 'Quelle règle l’aurait refusé à l’entrée ?',
      table: () => [['Règle', 'Effet'], ['p=none', 'livré'], ['p=quarantine', 'rangé en spam'], ['p=reject', 'refusé']],
      among: [['p=none', 'C’est la règle d’aujourd’hui : le mail est arrivé.'], ['p=quarantine', 'Il serait encore là, dans les spams. Quelqu’un pourrait l’ouvrir.'], ['p=reject', null]],
      hints: ['Relis la fiche.', 'reject, en anglais : rejeter.', 'p=reject. On commence par none pour observer, puis on durcit.'],
    }),
    find({
      seat: 'poste',
      say: 'Dernier mail : compte.eml. Attention, tous les contrôles passent.',
      goal: 'Pour quel domaine, écrit après header.from= ? `grep \'spf\' ~/mails/compte.eml`',
      hints: ['C’est la fin de la ligne.', 'Compare-le lettre par lettre avec quai9.example.', 'Tape `grep \'spf\' ~/mails/compte.eml` et recopie le dernier mot après le signe =.'],
      solve: () => [`grep 'spf' ${MAILS}/compte.eml`],
      value: (w) => bait(w),
      wrong: 'Tout au bout de la ligne, après header.from=.',
    }),
    pick({
      say: 'SPF, DKIM et DMARC réussis, pour un domaine qui n’est pas le nôtre.',
      goal: 'Peut-on faire confiance à ce mail ?',
      among: [['Oui, tout est réussi', 'Les contrôles prouvent d’où il vient, pas que l’expéditeur est honnête.'], ['Non, le domaine est à un autre', null], ['Oui, s’il est bien écrit', 'Les escrocs écrivent très bien aujourd’hui.']],
      hints: ['Un escroc peut aussi bien régler son propre domaine.', 'pass répond à : vient-il vraiment de ce domaine ?', 'Non : il vient bien de ce domaine, mais ce domaine n’est pas à nous.'],
    }),
  ],
  recap: [
    { term: 'SPF', text: 'ce serveur a-t-il le droit d’écrire ?' },
    { term: 'DKIM', text: 'le mail est-il signé ?' },
    { term: 'DMARC', text: 'que faire quand ça rate' },
  ],
  practice: 'dig +short TXT _dmarc.example.com',
  demos: [demo(1502, () => [
    { say: 'Au-dessus du texte, chaque serveur a laissé une trace. Ce sont les en-têtes.', cmd: 'cat ~/mails/lettre.eml', mark: 'Received: from' },
    { say: 'D’où vient-il ? Je lis l’adresse entre parenthèses.', mark: '203.0.113.30', front: 'terminal' },
    { say: 'Notre serveur a fait trois contrôles, et noté les résultats sur une seule ligne.', cmd: 'grep \'spf\' ~/mails/lettre.eml', mark: 'spf=pass' },
    { say: 'Je les lis toujours ensemble, avec le domaine.', table: [['Contrôle', 'Question'], ['spf', 'serveur autorisé ?'], ['dkim', 'mail signé ?'], ['dmarc', 'et sinon, que faire ?'], ['header.from', 'pour quel domaine ?']], front: 'terminal' },
    { say: 'Trois réussites, et le domaine est bien celui du bulletin que je lis. À toi.', mark: 'header.from=bulletin.example' },
  ], { setup: onDesk((m) => mail(m, 'lettre', 'Le Bulletin <lettre@bulletin.example>', 'Les nouvelles du port', 'Bonne lecture.', trace('mail.bulletin.example', '203.0.113.30', 'spf=pass smtp.mailfrom=bulletin.example; dkim=pass header.d=bulletin.example; dmarc=pass (p=reject) header.from=bulletin.example'))) })],
}

const DNSLOG = '/var/log/dnsmasq.log'
const PHISHED = 'tempete-22'
const seatOf = (w: World, name: (typeof STAFF)[number]) => inside(w, 151 + STAFF.indexOf(name))
const staff = (m: Machine) => STAFF.forEach((name, i) => user(m, name, 1001 + i))
const guarded = (m: Machine) => rules(m, { action: 'allow', port: '22' }, { action: 'allow', port: '80' })
const arrivals = (w: World): Shot[] => STAFF.map((name, i) => [at(7, 40 + i * 7, dice(w)(0, 59)), entered(name, seatOf(w, name), 'publickey')])
const asked = (m: Machine, ...queries: [at: number, name: string, ip: string][]) =>
  put(m, DNSLOG, queries.toSorted(([a], [b]) => a - b).map(([t, name, ip]) => `Jan 12 ${clock(t)} serveur dnsmasq[612]: query[A] ${name} from ${ip}\n`).join(''), 'root', 0o640)
/** Le trafic ordinaire d'une matinée. */
const chatter = (w: World, n: number): [number, string, string][] => {
  const d = dice(w)
  return Array.from({ length: n }, (_, i) => [at(8, 5) + i * d(40, 90), ['intranet.quai9.lan', 'meteo.example', 'wiki.example', 'bulletin.example'][d(0, 3)]!, inside(w, 151 + d(0, 5))])
}
const clickers = (w: World) => [...STAFF, 'oda', 'marc'].map((_, i) => inside(w, 151 + i)).filter((ip) => ip === seatOf(w, victim(w)) || ip.endsWith('.154') || ip.endsWith('.155'))
const victim = (w: World) => one(w, STAFF)
const clicked = onServer((m, w) => {
  staff(m)
  guarded(m)
  setPassword(m, victim(w), PHISHED)
  const d = dice(w)
  const start = at(8, 51, d(0, 40))
  const [first, ...others] = [seatOf(w, victim(w)), inside(w, 154), inside(w, 155)]
  asked(m, ...chatter(w, 40), [start, trap(w), first!], [start + 48, trap(w), first!], ...others.flatMap((ip, i): [number, string, string][] => [[start + 200 + i * 170, trap(w), ip], ...(d(0, 1) ? [[start + 230 + i * 170, trap(w), ip] as [number, string, string]] : [])]))
  auth(m, ...arrivals(w), [at(9, d(20, 50), d(0, 59)), entered(victim(w), foes(w)[0])])
})
export const quiAClique: Mission = {
  id: 'qui-a-clique',
  title: 'Qui a cliqué ?',
  xp: 160,
  server: true,
  build: (seed) => office(seed),
  setup: clicked,
  steps: [
    find({
      seat: 'serveur',
      say: 'Léa a signalé le mail. Avant d’ouvrir un site, chaque poste demande son adresse au [DNS].',
      goal: 'Ce journal note tout. Combien de demandes pour le domaine piégé, dans `/var/log/dnsmasq.log` ?',
      table: (w) => [['Alerte', ''], ['Mail reçu', '08:47'], ['Lien piégé', trap(w)]],
      hints: ['grep -c compte les lignes. Il faut sudo.', 'Le domaine piégé est dans la fiche.', 'Tape `sudo grep -c \'<domaine>\' /var/log/dnsmasq.log`.'],
      solve: (w) => [`sudo grep -c '${trap(w)}' ${DNSLOG}`],
      value: (w) => String(linesOf(server(w), DNSLOG, trap(w)).length),
      wrong: 'grep -c avec le domaine de la fiche, sur /var/log/dnsmasq.log.',
    }),
    act({
      seat: 'serveur',
      say: 'Un même poste demande parfois deux fois. Ce sont les postes qui comptent.',
      goal: 'Garde seulement leur adresse, une fois chacune : awk, puis sort, puis uniq.',
      table: (w) => [['Alerte', ''], ['Mail reçu', '08:47'], ['Lien piégé', trap(w)]],
      hints: ['L’adresse est le dernier mot de la ligne : $NF.', 'uniq ne fusionne que des lignes voisines, donc sort passe avant.', 'Ajoute `| awk \'{print $NF}\' | sort | uniq` après ton grep, sans -c.'],
      solve: (w) => [`sudo grep '${trap(w)}' ${DNSLOG} | awk '{print $NF}' | sort | uniq`],
      done: (a, w) => (a.lines.length === clickers(w).length && clickers(w).every((ip) => a.lines.some((l) => l.trim() === ip)) ? null : ''),
    }),
    find({
      seat: 'serveur',
      say: 'Trois postes ont ouvert la page. Quelqu’un y a-t-il donné son mot de passe ?',
      goal: 'Une connexion vient d’Internet, pas du bureau. Quel compte ? `sudo grep \'Accepted\' /var/log/auth.log`',
      hints: ['Nos adresses commencent toutes par 192.168.', 'Cherche l’adresse différente, après from.', 'Lance la commande : le compte est sur la dernière ligne, après for.'],
      solve: () => [`sudo grep 'Accepted' ${AUTH}`],
      value: (w) => victim(w),
      wrong: 'La ligne dont l’adresse ne commence pas par 192.168 : le nom est après for.',
    }),
    act({
      seat: 'serveur',
      say: 'Le mot de passe est parti avec la page. Chaque minute compte.',
      goal: 'Verrouille ce compte avec `sudo passwd -l`, suivi de son nom.',
      hints: ['l pour lock : verrouiller.', 'Le nom trouvé juste avant.', 'Tape `sudo passwd -l`, puis lea, nina ou timo, selon ta réponse.'],
      solve: (w) => [`sudo passwd -l ${victim(w)}`],
      done: (_, w) => (knows(server(w), victim(w), PHISHED) ? '' : null),
    }),
    pick({
      say: 'D’autres collègues liront ce mail après le déjeuner.',
      goal: 'Comment protéger tout le bureau d’un coup ?',
      among: [['Bloquer le domaine au DNS', null], ['Écrire à l’escroc', 'Il saura que tu l’as vu, et changera de domaine.'], ['Couper Internet pour tous', 'Tu arrêtes aussi le travail de tout le monde, pour un seul domaine.']],
      hints: ['Par où passe chaque poste avant d’ouvrir un site ?', 'Si le DNS ne répond pas, la page ne s’ouvre pas.', 'Bloquer le domaine au DNS : le lien ne mène plus nulle part.'],
    }),
    pick({
      say: 'Reste la personne qui a donné son mot de passe. Elle s’en veut.',
      goal: 'Que lui dis-tu ?',
      among: [['Tu seras sanctionné', 'La prochaine fois, elle se taira. Et toi, tu découvriras l’attaque trop tard.'], ['Merci de nous aider à comprendre', null], ['Rien, c’est réglé', 'Elle utilise peut-être ce mot de passe ailleurs. Il faut lui parler.']],
      hints: ['Que veux-tu qu’elle fasse la prochaine fois ?', 'Une équipe qui a peur ne signale plus rien.', 'Remercie-la, puis demande où elle utilise encore ce mot de passe.'],
    }),
  ],
  recap: [
    { term: 'Journal DNS', text: 'quel poste a demandé quel site' },
    { term: 'awk, sort, uniq', text: 'une ligne par poste' },
    { term: 'Sans punir', text: 'on signale plus vite quand on n’a pas peur' },
  ],
  practice: 'resolvectl statistics',
  demos: [demo(1503, (w) => [
    { say: 'Ce journal note chaque site demandé : quand, quel nom, et par quel poste.', cmd: `sudo tail -n 3 ${DNSLOG}`, mark: 'query[A]' },
    { say: 'Qui lit la météo ? Je ne garde que ces lignes.', cmd: `sudo grep 'meteo.example' ${DNSLOG} | head -n 4`, mark: 'meteo.example' },
    { say: 'Seule l’adresse m’intéresse : le dernier mot, $NF.', cmd: `sudo grep 'meteo.example' ${DNSLOG} | awk '{print $NF}' | head -n 4` },
    { say: 'Je trie, puis je fusionne. Une ligne par poste : la liste est claire.', cmd: `sudo grep 'meteo.example' ${DNSLOG} | awk '{print $NF}' | sort | uniq`, mark: inside(w, 151) },
    { say: 'Pour la météo, aucun danger. Pour un site piégé, c’est la liste des gens à appeler. À toi.' },
  ], { seat: 'serveur', setup: onServer((m, w) => asked(m, ...chatter(w, 40), [at(8, 4), 'meteo.example', inside(w, 151)])) })],
}

const QUARANTINE = '/home/tech/quarantaine'
const KNOWN = `${QUARANTINE}/connus.txt`
/** Du texte, rien d'autre : ces « programmes » ne contiennent que leurs deux premières lettres et une phrase. */
const program = (tag: string) => `MZ\nThis program cannot be run in DOS mode.\n${tag}\n`
const billNo = (w: World) => dice(w)(2100, 2990)
const bill = (w: World) => `${QUARANTINE}/facture_${billNo(w)}.pdf.exe`
const twinFile = (w: World) => `scan-${dice(w)(300, 899)}.exe`
const family = (w: World) => one(w, ['Mascaret', 'Ressac', 'Lamproie'])
const hashOf = (m: Machine, path: string) => sha256(readRoot(m, path))
const attached = onDesk((m, w) => {
  const code = program(`exemple ${billNo(w)}`)
  put(m, bill(w), code, 'tech')
  put(m, `${QUARANTINE}/bon-livraison.pdf`, '%PDF-1.7\nBon de livraison, quai 9.\n', 'tech')
  put(m, `${QUARANTINE}/horaires.pdf`, program(`autre exemple ${billNo(w)}`), 'tech')
  const fakes = ['Bernacle', 'Goemon', 'Embrun', 'Estran'].map((name) => `${sha256(name + billNo(w))}  ${name}\n`)
  put(m, KNOWN, [...fakes.slice(0, 2), `${sha256(code)}  ${family(w)}\n`, ...fakes.slice(2)].join(''), 'tech')
  put(m, `/home/tech/Téléchargements/${twinFile(w)}`, code, 'tech')
  put(m, '/home/tech/Téléchargements/note-de-frais.pdf', '%PDF-1.7\nNote de frais.\n', 'tech')
})
export const pieceJointe: Mission = {
  id: 'piece-jointe',
  title: 'La pièce jointe',
  xp: 150,
  build: (seed) => office(seed),
  setup: attached,
  steps: [
    find({
      seat: 'poste',
      say: 'Trois pièces jointes sont en quarantaine. On les étudie sans jamais les ouvrir.',
      goal: 'Quelle est la vraie extension de la facture ? `ls ~/quarantaine`',
      hints: ['L’extension est ce qui suit le dernier point.', 'Il y a deux points dans ce nom.', 'Tape `ls ~/quarantaine` : la facture finit par exe.'],
      solve: () => [`ls ${QUARANTINE}`],
      value: () => ['exe', '.exe'],
      wrong: (v) => (v.includes('pdf') ? 'pdf est au milieu du nom. Seule la fin compte.' : 'Ce qui suit le tout dernier point du nom.'),
    }),
    pick({
      say: 'Un exe est un programme. Pourquoi écrire .pdf juste avant ?',
      goal: 'Que verra Léa sur son Windows ?',
      among: [['Le nom complet', 'Par défaut, Windows cache les extensions qu’il connaît.'], ['Un nom qui finit par .pdf', null], ['Un message d’erreur', 'Windows ne trouve rien d’étrange à ce nom.']],
      hints: ['Windows cache la dernière extension.', 'Retire .exe de la fin du nom.', 'Il reste un nom qui finit par .pdf : elle croit ouvrir une facture.'],
    }),
    find({
      seat: 'poste',
      say: 'Un nom ment facilement. Les premières lettres du contenu, moins : %PDF ou MZ, un programme Windows.',
      goal: 'Quel autre fichier est un programme déguisé ? `head -n 1 ~/quarantaine/*.pdf`',
      hints: ['head montre le nom, puis la première ligne.', 'Un vrai PDF commence par %PDF.', 'Tape `head -n 1 ~/quarantaine/*.pdf` : horaires.pdf commence par MZ.'],
      solve: () => [`head -n 1 ${QUARANTINE}/*.pdf`],
      value: () => ['horaires.pdf', 'horaires', `${QUARANTINE}/horaires.pdf`],
      wrong: 'Celui dont la première ligne est MZ.',
    }),
    find({
      seat: 'poste',
      say: 'Une [empreinte] identifie un fichier. connus.txt liste celles de programmes dangereux déjà vus.',
      goal: 'Calcule celle de la facture avec sha256sum, puis cherche-la dans connus.txt. Quel est son nom ?',
      hints: ['Les huit premiers caractères de l’empreinte suffisent pour chercher.', 'Tape `sha256sum ~/quarantaine/*` pour voir les empreintes.', 'Puis `grep \'<début de l’empreinte>\' ~/quarantaine/connus.txt` : le nom est au bout.'],
      solve: (w) => [`sha256sum ${bill(w)}`, `grep '${hashOf(poste(w), bill(w)).slice(0, 8)}' ${KNOWN}`],
      value: (w) => family(w),
      wrong: 'Cherche dans connus.txt le début de l’empreinte de la facture. Le nom est au bout de la ligne.',
    }),
    find({
      seat: 'poste',
      say: 'Un même contenu garde la même empreinte, même renommé. C’est un [indice de compromission].',
      goal: 'La facture se cache aussi dans `~/Téléchargements`. Sous quel nom ?',
      hints: ['Calcule les empreintes de ce dossier.', 'Compare leur début avec celle de la facture.', 'Tape `sha256sum ~/Téléchargements/*` : c’est le fichier scan.'],
      solve: () => ['sha256sum ~/Téléchargements/*'],
      value: (w) => [twinFile(w), `~/téléchargements/${twinFile(w)}`, `/home/tech/téléchargements/${twinFile(w)}`],
      wrong: 'Celui dont l’empreinte est identique à celle de la facture.',
    }),
    pick({
      say: 'horaires.pdf est aussi un programme déguisé, mais son empreinte n’est pas dans la liste.',
      goal: 'Qu’en conclus-tu ?',
      among: [['Il est sans danger', 'La liste ne contient que ce qui a déjà été vu. Il peut être tout neuf.'], ['Il est inconnu, donc à surveiller', null], ['La liste est cassée', 'Elle vient de reconnaître la facture.']],
      hints: ['Une liste ne connaît que le passé.', 'Changer une seule lettre change toute l’empreinte.', 'Inconnu ne veut pas dire sûr : il reste en quarantaine.'],
    }),
    pick({
      say: 'Des sites publics comparent un fichier avec des dizaines d’antivirus. Ce que tu envoies y reste.',
      goal: 'Qu’envoies-tu en premier ?',
      among: [['Le fichier entier', 'S’il contient des données de l’entreprise, elles deviennent publiques. Et l’attaquant peut le remarquer.'], ['Son empreinte', null], ['Le mail complet de Léa', 'Il contient son nom, son adresse et peut-être un secret.']],
      hints: ['Que peut-on lire à partir d’une empreinte ?', 'On ne peut pas revenir au contenu.', 'L’empreinte suffit pour savoir si le fichier est déjà connu.'],
    }),
  ],
  recap: [
    { term: 'Extension', text: 'seule la dernière compte' },
    { term: 'MZ, %PDF', text: 'le contenu parle mieux que le nom' },
    { term: 'Empreinte', text: 'retrouve un fichier, même renommé' },
  ],
  practice: 'file ~/Downloads/* ; sha256sum ~/Downloads/*',
  demos: [demo(1504, () => [
    { say: 'Je regarde les noms, sans rien ouvrir.', cmd: 'ls ~/quarantaine', mark: 'menu.txt.scr' },
    { say: 'La dernière extension est scr : un programme aussi. Je lis sa première ligne.', cmd: 'head -n 1 ~/quarantaine/menu.txt.scr', mark: 'MZ' },
    { say: 'MZ : un programme Windows. Le mot txt ne servait qu’à rassurer.' },
    { say: 'Je calcule son empreinte.', cmd: 'sha256sum ~/quarantaine/menu.txt.scr', mark: sha256(program('démonstration')).slice(0, 8) },
    { say: 'Les huit premiers caractères suffisent pour chercher dans la liste.', cmd: `grep '${sha256(program('démonstration')).slice(0, 8)}' ~/quarantaine/connus.txt`, mark: 'Patelle' },
    { say: 'Trouvé : un programme dangereux déjà connu. Il ne sortira pas de quarantaine. À toi.' },
  ], { setup: onDesk((m) => {
    put(m, `${QUARANTINE}/menu.txt.scr`, program('démonstration'), 'tech')
    put(m, KNOWN, `${sha256('Bulot')}  Bulot\n${sha256(program('démonstration'))}  Patelle\n`, 'tech')
  }) })],
}

const PHOTO = '/home/tech/Images/mouillage.jpg'
const PUBLIC = '/home/tech/Images/publique.jpg'
const north = (w: World) => dice(w)(45, 48)
const shotAt = (w: World) => `06:${dice(w)(10, 55)}:${dice(w)(10, 59)}`
const jpeg = (...tags: [string, string][]) => `ÿØÿà\n${tags.map((t) => `${t.join('\t')}\n`).join('')}`
/** En pleine mer : la position ne désigne la maison de personne. */
const snapshot = onDesk((m, w) => put(m, PHOTO, jpeg(['Camera Model Name', 'Phare P12'], ['Date/Time Original', `2026:01:09 ${shotAt(w)}`], ['GPS Position', `${north(w)} deg ${dice(w)(1, 59)}' 12.00" N, 9 deg 30' 6.00" W`], ['Image Size', '4032x3024']), 'tech'))
export const photoBavarde: Mission = {
  id: 'photo-bavarde',
  title: 'La photo bavarde',
  xp: 120,
  build: (seed) => office(seed),
  setup: snapshot,
  steps: [
    find({
      seat: 'poste',
      say: 'Timo veut publier la photo d’un bateau. Le client exige que son mouillage reste secret.',
      goal: 'La photo contient aussi du texte caché : l’[EXIF]. À quelle heure a-t-elle été prise ? `exiftool ~/Images/mouillage.jpg`',
      hints: ['Cherche Date/Time Original.', 'La date vient d’abord, puis l’heure.', 'Tape `exiftool ~/Images/mouillage.jpg` et recopie l’heure.'],
      solve: () => [`exiftool ${PHOTO}`],
      value: (w) => hourOf(shotAt(w)),
      wrong: 'Ligne Date/Time Original, après la date.',
    }),
    find({
      seat: 'poste',
      say: 'Le téléphone a aussi noté l’endroit, à quelques mètres près.',
      goal: 'GPS Position : combien de degrés nord ?',
      hints: ['deg veut dire degrés, N veut dire nord.', 'C’est le premier nombre de la ligne.', 'Relance `exiftool ~/Images/mouillage.jpg` et lis le nombre avant deg.'],
      solve: () => [`exiftool ${PHOTO}`],
      value: (w) => String(north(w)),
      wrong: 'Ligne GPS Position, le tout premier nombre.',
    }),
    act({
      seat: 'poste',
      say: 'On nettoie toujours une copie. L’original peut servir de preuve.',
      goal: 'Copie la photo sous le nom `publique.jpg`, dans le même dossier.',
      hints: ['cp, l’original, puis la copie.', 'Les deux chemins commencent par ~/Images/.', 'Tape `cp ~/Images/mouillage.jpg ~/Images/publique.jpg`.'],
      solve: () => [`cp ${PHOTO} ${PUBLIC}`],
      done: (a, w) => {
        if (!has(poste(w), PHOTO)) return 'L’original a changé de nom. Rends-lui le sien avec mv, puis copie-le avec cp.'
        if (has(poste(w), PUBLIC)) return null
        return /^cp\b/.test(a.cmd) && !a.lines.length ? 'Copié, mais ailleurs ou sous un autre nom. Il faut : ~/Images/publique.jpg' : ''
      },
    }),
    act({
      seat: 'poste',
      say: '-all= remplace toutes les étiquettes par du vide.',
      goal: 'Efface celles de la copie : `exiftool -all= ~/Images/publique.jpg`',
      hints: ['Rien après le signe = : c’est voulu.', 'Vise bien publique.jpg, pas l’original.', 'Tape `exiftool -all= ~/Images/publique.jpg`.'],
      solve: () => [`exiftool -all= ${PUBLIC}`],
      done: (_, w) => {
        if (!readRoot(poste(w), PUBLIC).includes('GPS')) return null
        return readRoot(poste(w), PHOTO).includes('GPS') ? '' : 'Tu viens de nettoyer l’original. La copie, elle, contient encore la position.'
      },
    }),
    act({
      seat: 'poste',
      say: 'On ne publie rien sans avoir vérifié.',
      goal: 'Relis la copie. GPS Position doit avoir disparu.',
      hints: ['La même commande qu’au début.', 'Avec publique.jpg.', 'Tape `exiftool ~/Images/publique.jpg`.'],
      solve: () => [`exiftool ${PUBLIC}`],
      done: (a) => (a.cmd.includes('exiftool') && shown(a, 'publique.jpg') ? (shown(a, 'GPS') ? 'La position est encore là.' : null) : ''),
    }),
    pick({
      say: 'Les grands réseaux sociaux effacent souvent l’EXIF. Pas tous, et pas partout.',
      goal: 'Où la position partirait-elle presque toujours avec la photo ?',
      among: [['Sur une capture d’écran', 'Une capture est une nouvelle image : elle n’a pas la position de l’ancienne.'], ['Dans un mail, en pièce jointe', null], ['Sur une photo imprimée', 'Le papier ne garde que l’image.']],
      hints: ['Où le fichier voyage-t-il sans être modifié ?', 'Une pièce jointe est une copie exacte.', 'Par mail, le fichier arrive entier, étiquettes comprises.'],
    }),
  ],
  recap: [
    { term: 'EXIF', text: 'date, téléphone, position' },
    { term: 'Copie', text: 'on nettoie la copie, on garde l’original' },
    { term: '-all=', text: 'efface toutes les étiquettes' },
  ],
  practice: 'sudo apt install libimage-exiftool-perl && exiftool photo.jpg',
  demos: [demo(1505, () => [
    { say: 'Une photo de grue, sans rien de spécial à l’œil. Je demande ses étiquettes.', cmd: 'exiftool ~/Images/grue.jpg', mark: 'Camera Model Name' },
    { say: 'Le modèle du téléphone, la date et l’heure. Et surtout, l’endroit.', mark: 'GPS Position', front: 'terminal' },
    { say: 'Je fais une copie, pour ne jamais abîmer l’original.', cmd: 'cp ~/Images/grue.jpg ~/Images/grue-site.jpg' },
    { say: 'J’efface tout sur la copie.', cmd: 'exiftool -all= ~/Images/grue-site.jpg', mark: 'updated' },
    { say: 'Et je vérifie : plus de date, plus de position. Celle-ci peut partir. À toi.', cmd: 'exiftool ~/Images/grue-site.jpg', mark: 'grue-site.jpg' },
  ], { setup: onDesk((m) => put(m, '/home/tech/Images/grue.jpg', jpeg(['Camera Model Name', 'Balise 7'], ['Date/Time Original', '2026:01:05 14:22:08'], ['GPS Position', '44 deg 6\' 0.00" N, 10 deg 2\' 0.00" W']), 'tech')) })],
}

const PROOF = '/srv/preuves'
const SEALS = `${PROOF}/empreintes.txt`
const OLD = '/srv/dossier-7'
const OLDLOGS = ['access.log', 'auth.log', 'ufw.log'] as const
const touched = (w: World) => one(w, OLDLOGS)
/** Le dossier des preuves appartient à admin : il peut y écrire sans être root. */
const box = (m: Machine) => {
  put(m, `${PROOF}/LISEZMOI.txt`, 'Copies de preuves. On ne modifie rien ici.\n')
  Object.assign(get(m, 'root', PROOF), { owner: 'admin' })
}
const evidenceRoom = onServer((m, w) => {
  staff(m)
  box(m)
  auth(m, ...arrivals(w), ...burst(foes(w)[0], at(2, 11, 4), dice(w)(9, 20), 'root', 'timo'), [at(2, 14, 30), entered('timo', foes(w)[0])])
  for (const name of OLDLOGS) put(m, `${OLD}/${name}`, `Jan  5 04:12:00 serveur dossier 7, ${name}\nJan  5 04:12:09 serveur fin du relevé\n`)
  put(m, `${OLD}/empreintes.txt`, OLDLOGS.map((name) => `${hashOf(m, `${OLD}/${name}`)}  ${OLD}/${name}\n`).join(''))
  put(m, `${OLD}/${touched(w)}`, `Jan  5 04:12:00 serveur dossier 7, ${touched(w)}\n`)
})
export const preuves: Mission = {
  id: 'preuves',
  title: 'Ne rien abîmer',
  xp: 150,
  server: true,
  build: (seed) => office(seed),
  setup: evidenceRoom,
  steps: [
    pick({
      say: 'Quelqu’un est entré cette nuit. Un collègue veut tout effacer et réinstaller, tout de suite.',
      goal: 'Que réponds-tu ?',
      among: [['D’accord, au plus vite', 'Tu ne sauras jamais par où il est entré. Il reviendra par la même porte.'], ['D’abord, copier les preuves', null], ['Non, on ne touche à rien', 'Le serveur doit être nettoyé. Mais pas avant d’avoir compris.']],
      hints: ['Que perd-on en effaçant le disque ?', 'Les journaux sont le seul témoin.', 'On copie d’abord les preuves. Ensuite seulement, on nettoie.'],
    }),
    act({
      seat: 'serveur',
      say: 'Les intrus effacent volontiers leurs traces. Mets le journal à l’abri.',
      goal: 'Copie `/var/log/auth.log` dans le dossier `/srv/preuves`.',
      hints: ['cp copie. Il faut root pour lire ce journal.', 'sudo cp, le journal, puis le dossier.', `Tape \`sudo cp ${AUTH} ${PROOF}/\`.`],
      solve: () => [`sudo cp ${AUTH} ${PROOF}/`],
      done: (_, w) => {
        const m = server(w)
        if (!readRoot(m, AUTH).includes('from ')) return 'Tu as déplacé l’original. Remets-le à sa place avec mv, puis copie-le avec cp.'
        if (has(m, `${PROOF}/auth.log`)) return null
        return list(m, 'root', PROOF).some((name) => readRoot(m, `${PROOF}/${name}`) === readRoot(m, AUTH)) ? 'La copie est là, sous un autre nom. Garde auth.log : on saura d’où elle vient.' : ''
      },
    }),
    act({
      seat: 'serveur',
      say: 'Comment prouver, dans six mois, que cette copie n’a pas changé ? Avec son [empreinte].',
      goal: 'Calcule-la avec sudo et `sha256sum`, puis range-la avec > dans `/srv/preuves/empreintes.txt`.',
      hints: ['> écrit le résultat dans un fichier.', 'sudo sha256sum, la copie, >, puis empreintes.txt.', `Tape \`sudo sha256sum ${PROOF}/auth.log > ${SEALS}\`.`],
      solve: () => [`sudo sha256sum ${PROOF}/auth.log > ${SEALS}`],
      done: (_, w) => {
        const m = server(w)
        if (!has(m, SEALS)) return ''
        return readRoot(m, SEALS).includes(`${hashOf(m, `${PROOF}/auth.log`)}  ${PROOF}/auth.log`) ? null : 'empreintes.txt ne contient pas l’empreinte de la copie. Écris son chemin en entier.'
      },
    }),
    act({
      seat: 'serveur',
      say: 'Une preuve se lit, elle ne se modifie pas.',
      goal: 'Retire à tous le droit d’écrire dans la copie, avec sudo, chmod et `a-w`.',
      hints: ['a : tout le monde. -w : sans écriture.', `Le chemin est ${PROOF}/auth.log.`, `Tape \`sudo chmod a-w ${PROOF}/auth.log\`.`],
      solve: () => [`sudo chmod a-w ${PROOF}/auth.log`],
      done: (_, w) => ((modeOf(server(w), `${PROOF}/auth.log`) ?? 0o222) & 0o222 ? '' : null),
    }),
    act({
      seat: 'serveur',
      say: '-c relit la liste, recalcule chaque empreinte et compare.',
      goal: 'Vérifie ta copie : `sudo sha256sum -c /srv/preuves/empreintes.txt`',
      hints: ['c comme check : contrôler.', 'OK : rien n’a bougé. FAILED : le contenu a changé.', `Tape \`sudo sha256sum -c ${SEALS}\`.`],
      solve: () => [`sudo sha256sum -c ${SEALS}`],
      done: (a) => (a.cmd.includes('-c') && shown(a, 'auth.log: OK') ? null : ''),
    }),
    find({
      seat: 'serveur',
      say: 'Un ancien dossier doit partir chez l’avocat. Est-il intact ?',
      goal: 'Contrôle `/srv/dossier-7/empreintes.txt` de la même façon. Quel fichier a changé ?',
      hints: ['La même commande, avec un autre chemin.', 'Cherche la ligne FAILED.', `Tape \`sudo sha256sum -c ${OLD}/empreintes.txt\`.`],
      solve: () => [`sudo sha256sum -c ${OLD}/empreintes.txt`],
      value: (w) => [touched(w), `${OLD}/${touched(w)}`],
      wrong: 'Celui dont la ligne finit par FAILED.',
    }),
    pick({
      say: 'Quelqu’un a modifié ce fichier, et personne ne sait qui.',
      goal: 'Qu’aurait-il fallu noter depuis le début ?',
      among: [['Qui a copié, quand, et où', null], ['Le nom de l’attaquant', 'On ne le connaît presque jamais. Et ça ne protège pas le fichier.'], ['Le prix du serveur', 'Utile pour l’assurance, pas pour la preuve.']],
      hints: ['Chaque personne qui touche la preuve doit laisser son nom.', 'On parle de chaîne de possession.', 'Qui, quand, où : un registre que l’on remplit à chaque passage.'],
    }),
  ],
  recap: [
    { term: 'Copier', text: 'avant de nettoyer, toujours' },
    { term: 'sha256sum -c', text: 'prouve que rien n’a changé' },
    { term: 'Registre', text: 'qui, quand, où' },
  ],
  practice: 'sha256sum rapport.pdf > sceau.txt && sha256sum -c sceau.txt',
  demos: [demo(1506, () => [
    { say: 'Je copie le journal du site, sans toucher à l’original.', cmd: `sudo cp ${WEB} ${PROOF}/` },
    { say: 'Je calcule l’empreinte de ma copie, et je la garde dans un fichier.', cmd: `sudo sha256sum ${PROOF}/access.log > ${PROOF}/sceau.txt` },
    { say: 'Une ligne : l’empreinte, puis le chemin.', cmd: `cat ${PROOF}/sceau.txt`, mark: `${PROOF}/access.log` },
    { say: 'Je contrôle : OK, la copie est intacte.', cmd: `sudo sha256sum -c ${PROOF}/sceau.txt`, mark: 'OK' },
    { say: 'Pour l’exemple, j’abîme une copie : une seule ligne de plus.', cmd: `echo 'essai' | cat - ${PROOF}/LISEZMOI.txt > ${PROOF}/brouillon.txt` },
    { say: 'Les deux textes se ressemblent, leurs empreintes pas du tout. À toi.', cmd: `sha256sum ${PROOF}/LISEZMOI.txt ${PROOF}/brouillon.txt` },
  ], { seat: 'serveur', setup: onServer((m) => box(m)) })],
}

const UFW = '/var/log/ufw.log'
const PRICES = '/srv/partage/tarifs.csv'
const drops = (w: World, start: number, ip: string, ports: number[]) => ports.map((p, i) => `Jan 12 ${clock(start + i)} serveur kernel: [UFW BLOCK] IN=eth0 OUT= SRC=${ip} DST=${ipOf(w, 'serveur')} LEN=44 PROTO=TCP SPT=${51234 + i} DPT=${p} SYN\n`).join('')
const visits = (w: World, start: number, n: number): Hit[] => {
  const d = dice(w)
  return Array.from({ length: n }, (_, i) => [start + i * d(4, 20), [inside(w, 151), inside(w, 152), '203.0.113.41'][d(0, 2)]!, ['/', '/horaires.html'][d(0, 1)]!])
}
/** Heures de la nuit : balayage, lecture du site, essais, entrée, copie, sortie. */
const story = (w: World) => {
  const d = dice(w)
  const scan = at(1, d(5, 40), d(0, 59))
  const read = scan + d(400, 900)
  const tries = read + d(300, 700)
  const n = d(6, 14)
  return { scan, read, tries, n, entry: tries + n * 2 + 3, copied: tries + n * 2 + d(120, 400), out: at(3, d(10, 50)) }
}
const spy = (w: World) => foes(w)[2]
const longNight = onServer((m, w) => {
  staff(m)
  guarded(m)
  const t = story(w)
  const name = victim(w)
  put(m, PRICES, 'produit;prix\ncordage;14\nbouée;32\n')
  put(m, UFW, drops(w, at(0, 20, 5), foes(w)[1], [23, 2323]) + drops(w, t.scan, spy(w), [21, 23, 445, 3306, 3389]), 'root', 0o640)
  web(m, ...visits(w, at(0, 50), 6), ...visits(w, at(7, 50), 14), [t.read, spy(w), '/'], [t.read + 9, spy(w), '/equipe.html', 200, 1840])
  auth(m, ...arrivals(w), ...burst(spy(w), t.tries, t.n, ...STAFF), [t.entry, entered(name, spy(w))], [t.copied, ran(name, `/usr/bin/cp ${PRICES} /tmp/t.csv`)])
})
const utc = (w: World) => clock(story(w).out - 3600).slice(0, 5)
export const chronologie: Mission = {
  id: 'chronologie',
  title: 'Remettre dans l’ordre',
  xp: 180,
  server: true,
  build: (seed) => office(seed),
  setup: longNight,
  steps: [
    find({
      seat: 'serveur',
      say: 'Un concurrent connaît nos tarifs. On part de la fin, et on remonte.',
      goal: 'sudo note chaque commande. Quel compte a copié tarifs.csv ? `sudo grep \'tarifs\' /var/log/auth.log`',
      hints: ['La commande est après COMMAND=.', 'Le compte est juste après sudo:', 'Lance la commande : le nom est entre sudo: et TTY.'],
      solve: () => [`sudo grep 'tarifs' ${AUTH}`],
      value: (w) => victim(w),
      wrong: 'Le nom est juste après sudo:, avant TTY.',
    }),
    find({
      seat: 'serveur',
      say: 'En pleine nuit. Est-ce bien cette personne, ou quelqu’un avec son compte ?',
      goal: 'Depuis quelle adresse est-elle entrée cette nuit-là ? Cherche Accepted dans `auth.log`.',
      hints: ['Il y a deux connexions pour ce compte : une au matin, une la nuit.', 'Celle de la nuit ne vient pas de 192.168.', 'Tape `sudo grep \'Accepted\' /var/log/auth.log` : première ligne, après from.'],
      solve: () => [`sudo grep 'Accepted' ${AUTH}`],
      value: (w) => spy(w),
      wrong: 'La connexion la plus tôt : l’adresse est après from.',
    }),
    find({
      seat: 'serveur',
      say: 'Cette adresse est le fil. Tire dessus : où est-elle encore passée ?',
      goal: 'Dans combien de journaux apparaît-elle ? `sudo grep -rl \'<adresse>\' /var/log`',
      hints: ['r fouille tout le dossier, l ne donne que les noms de fichiers.', 'Compte les lignes affichées.', 'Tape `sudo grep -rl \'<adresse>\' /var/log`, puis compte : il y en a trois.'],
      solve: (w) => [`sudo grep -rl '${spy(w)}' /var/log`],
      value: () => ['3', 'trois'],
      wrong: 'Un nom de fichier par ligne : combien de lignes ?',
    }),
    find({
      seat: 'serveur',
      say: 'Le pare-feu l’a vue en premier.',
      goal: 'À quelle heure commence-t-elle ? Cherche l’adresse dans `/var/log/ufw.log`.',
      hints: ['Les lignes sont dans l’ordre du temps.', 'Prends la première avec cette adresse.', 'Tape `sudo grep \'<adresse>\' /var/log/ufw.log | head -n 1`.'],
      solve: (w) => [`sudo grep '${spy(w)}' ${UFW} | head -n 1`],
      value: (w) => hourOf(linesOf(server(w), UFW, `${spy(w)} `)[0] ?? ''),
      wrong: 'La première ligne avec son adresse dans ufw.log.',
    }),
    find({
      seat: 'serveur',
      say: 'Puis elle visite le site, et elle essaie justement trois vrais prénoms. D’où les tient-elle ?',
      goal: 'Quelle page a-t-elle lue, après l’accueil ? Regarde `/var/log/nginx/access.log`.',
      hints: ['La même recherche, dans access.log.', 'La page est après GET.', 'Tape `sudo grep \'<adresse>\' /var/log/nginx/access.log` : c’est /equipe.html.'],
      solve: (w) => [`sudo grep '${spy(w)}' ${WEB}`],
      value: () => ['/equipe.html', 'equipe.html', 'equipe'],
      wrong: 'Deuxième ligne avec son adresse : la page est après GET.',
    }),
    find({
      say: 'Le journal du router est en UTC, l’heure de référence. En janvier, la France a une heure d’avance.',
      goal: 'Quelle heure était-il chez nous quand le fichier est sorti ?',
      table: (w) => [['Router', ''], ['Envoi vers', spy(w)], ['Heure UTC', utc(w)], ['Heure du bureau', '?']],
      hints: ['Une heure d’avance : on ajoute.', 'Seul le premier nombre change.', 'Ajoute 1 au nombre des heures, et garde les minutes.'],
      value: (w) => hourOf(`${clock(story(w).out).slice(0, 5)}:00`),
      wrong: 'Heure UTC, plus une heure.',
    }),
    pick({
      say: 'Trois journaux, une seule histoire.',
      goal: 'Dans quel ordre s’est-elle passée ?',
      among: [['Entrée, repérage, copie', 'Relis les heures : il a regardé le pare-feu et le site avant d’entrer.'], ['Repérage, entrée, copie', null], ['Copie, entrée, repérage', 'Il faut être entré pour copier.']],
      hints: ['Remets les heures trouvées dans l’ordre.', 'Le pare-feu, puis le site, puis le compte.', 'Repérage, entrée, copie : presque toutes les attaques suivent cet ordre.'],
    }),
  ],
  recap: [
    { term: 'Une adresse', text: 'le fil qui relie les journaux' },
    { term: 'grep -rl', text: 'dans quels fichiers ?' },
    { term: 'UTC', text: 'même horloge pour tous, sinon l’ordre ment' },
  ],
  practice: 'timedatectl ; date -u',
  demos: [demo(1507, (w) => [
    { say: 'Un fichier a disparu du partage. sudo a noté la commande.', cmd: `sudo grep 'inventaire' ${AUTH}`, mark: 'COMMAND=/usr/bin/mv' },
    { say: 'Timo, à 9 h 12. D’où était-il connecté ?', cmd: `sudo grep 'Accepted publickey for timo' ${AUTH}`, mark: seatOf(w, 'timo') },
    { say: 'De son poste. Je cherche cette adresse dans tous les journaux à la fois.', cmd: `sudo grep -rl '${seatOf(w, 'timo')}' /var/log`, mark: '/var/log/auth.log' },
    { say: 'Je range ce que j’ai trouvé par heure. Une ligne, une preuve.', table: [['Heure', 'Fait'], ['07:54', 'Timo arrive'], ['09:12', 'il déplace le fichier'], ['?', 'à lui demander']], front: 'terminal' },
    { say: 'L’histoire est simple : un collègue a rangé. La tienne sera plus longue. À toi.' },
  ], { seat: 'serveur', setup: onServer((m, w) => {
    staff(m)
    auth(m, ...arrivals(w), [at(9, 12, 20), ran('timo', '/usr/bin/mv /srv/partage/inventaire.csv /srv/archives/')])
    web(m, ...visits(w, at(8, 0), 6))
  }) })],
}

const CLIENTS = '/srv/partage/clients.csv'
const STRAY = 'AAAAC3NzaC1lZDI1NTE5AAAAIUV4ZW1wbGVJbnZlbnRlUG91ckxlSmV1UXVhaQ'
const keysOf = (w: World) => `/home/${victim(w)}/.ssh/authorized_keys`
const intrusion = (w: World) => at(9, dice(w)(18, 50), dice(w)(0, 59))
const fullCase: Setup = (m, w) => {
  withKey(m, w)
  if (m.device === 'poste') return mail(m, 'virement', 'Direction Quai 9 <direction@quai9.example>', 'Virement à faire ce matin', `Le bon à signer : <a href="http://quai9.example.${trap(w)}/bon">https://quai9.example/bon</a>`, forged(w))
  if (m.device !== 'serveur') return
  staff(m)
  guarded(m)
  box(m)
  const name = victim(w)
  const entry = intrusion(w)
  setPassword(m, name, PHISHED)
  asked(m, ...chatter(w, 34), [at(8, 53, 12), trap(w), seatOf(w, name)], [at(8, 53, 40), trap(w), seatOf(w, name)])
  put(m, CLIENTS, `nom;mail\n${Array.from({ length: dice(w)(120, 320) }, (_, i) => `Client ${i + 1};client${i + 1}@mail.example\n`).join('')}`, 'root', 0o640)
  auth(m, ...arrivals(w), ...burst(foes(w)[0], at(4, 10, 8), 9, 'root', 'test'), [entry, entered(name, foes(w)[1])],
    [entry + 70, ran(name, `/usr/bin/cp ${CLIENTS} /tmp/c.csv`)], [entry + 130, ran(name, `/usr/bin/nano ${keysOf(w)}`)])
  put(m, keysOf(w), `ssh-ed25519 ${STRAY} portable@inconnu\n`, name, 0o600)
}
/** Ce qui manque encore au dossier. Les preuves d'abord : on ne nettoie pas ce qu'on n'a pas copié. */
function missing(w: World): string | null {
  const m = server(w)
  const foe = foes(w)[1]
  const files = list(m, 'root', PROOF).map((n) => `${PROOF}/${n}`)
  const texts = files.map((path) => ({ path, text: readRoot(m, path) }))
  const proof = texts.find(({ text }) => text.includes(entered(victim(w), foe).replace('sshd: ', '')))
  if (!proof) return 'Le dossier est vide. Où est la copie du journal qui prouve son entrée ?'
  if (!texts.some(({ text }) => text.includes(hashOf(m, proof.path)))) return 'La copie est là, mais rien ne prouve qu’elle n’a pas changé. Il manque son empreinte.'
  if (knows(m, victim(w), PHISHED) && passwordAllowed(m, victim(w))) return 'Le mot de passe volé marche toujours.'
  if (readRoot(m, keysOf(w)).includes(STRAY)) return 'Une clé inconnue ouvre encore le compte volé. Regarde dans son dossier .ssh.'
  if (allowed(m, foe, 22) || allowed(m, foe, 80)) return 'Son adresse passe encore le pare-feu.'
  if (!allowed(m, ipOf(w, SELF), 22) || !trusts(m, 'admin', readRoot(poste(w), '/home/tech/.ssh/id_ed25519.pub'))) return 'Ton propre poste n’entre plus : tu t’es enfermé dehors.'
  if (!openPorts(w.net, 'serveur').includes(80) || !allowed(m, '203.0.113.41', 80)) return 'Le site ne répond plus aux clients.'
  return null
}
export const dossier: Mission = {
  id: 'dossier',
  title: 'Le dossier complet',
  boss: true,
  xp: 320,
  server: true,
  build: (seed) => office(seed),
  setup: fullCase,
  steps: [
    find({
      seat: 'poste',
      say: 'Défi. Un faux mail de la direction est arrivé ce matin. Tu mènes l’enquête, du début à la fin.',
      goal: 'À quel domaine mène vraiment le lien de `~/mails/virement.eml` ?',
      miss: 5,
      hints: ['Affiche le mail, et regarde href.', 'Un domaine se lit par la fin, juste avant la page.', 'Tape `grep \'href\' ~/mails/virement.eml` : les deux mots avant /bon.'],
      solve: () => [`grep 'href' ${MAILS}/virement.eml`],
      value: (w) => [trap(w), `quai9.example.${trap(w)}`],
      wrong: 'Dans href, les deux derniers mots avant /bon.',
    }),
    find({
      seat: 'serveur',
      say: 'Quelqu’un a ouvert ce lien. Puis son compte a servi à une autre personne.',
      goal: 'Quel compte a été volé ? Tout est dans les journaux du serveur.',
      miss: 5,
      hints: ['dnsmasq.log dit quel poste a cliqué. auth.log dit qui utilise ce poste.', 'Vérifie : ce compte est aussi entré depuis Internet.', 'Tape `sudo grep \'Accepted\' /var/log/auth.log` : la seule adresse hors de 192.168.'],
      solve: () => [`sudo grep 'Accepted' ${AUTH}`],
      value: (w) => victim(w),
      wrong: 'Quel compte est entré depuis une adresse qui n’est pas au bureau ?',
    }),
    {
      seat: 'serveur',
      say: 'L’intrus peut encore revenir. Et sans preuve, ton rapport ne vaudra rien.',
      goal: 'Mets les preuves à l’abri dans `/srv/preuves`, puis ferme tous ses accès. Chaque oubli coûte 5 XP.',
      hints: [
        'Preuves : une copie et son empreinte. Accès : le compte, une clé, son adresse.',
        'Outils : cp, sha256sum et >, passwd -l, le fichier authorized_keys du compte volé, ufw insert 1.',
        'Copie auth.log, range son empreinte, verrouille le compte, vide sa clé avec sudo nano, puis bloque l’adresse.',
      ],
      expects: 'disk',
      action: 'Fermer le dossier',
      miss: 5,
      check: (a, w) => (a.kind === 'disk' ? missing(w) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: (w) => [
        `sudo cp ${AUTH} ${PROOF}/`, `sudo sha256sum ${PROOF}/auth.log > ${SEALS}`, `sudo passwd -l ${victim(w)}`,
        `sudo nano ${keysOf(w)}`, { path: keysOf(w), edit: () => '' }, `sudo ufw insert 1 deny from ${foes(w)[1]}`,
      ],
    },
    find({
      seat: 'serveur',
      say: 'Tout est fermé. La direction demande des faits.',
      goal: 'À quelle heure l’intrus est-il entré ?',
      miss: 5,
      hints: ['Ta copie du journal suffit.', 'Accepted, avec son adresse à lui.', 'Tape `sudo grep \'Accepted password\' /srv/preuves/auth.log` et recopie l’heure.'],
      solve: () => [`sudo grep 'Accepted password' ${PROOF}/auth.log`],
      value: (w) => hourOf(clock(intrusion(w))),
      wrong: 'La ligne Accepted password avec son adresse : l’heure est au début.',
    }),
    find({
      seat: 'serveur',
      say: 'Une fois entré, il a copié un fichier du partage. sudo l’a noté.',
      goal: 'Lequel ?',
      miss: 5,
      hints: ['Cherche COMMAND dans le journal.', 'La commande cp : d’abord la source, puis la copie.', 'Tape `sudo grep \'COMMAND\' /srv/preuves/auth.log` : c’est clients.csv.'],
      solve: () => [`sudo grep 'COMMAND' ${PROOF}/auth.log`],
      value: () => ['clients.csv', CLIENTS, 'partage/clients.csv'],
      wrong: 'Ligne COMMAND avec cp : le premier fichier.',
    }),
    pick({
      say: 'Des noms et des mails de clients sont dehors. Le [RGPD] s’applique.',
      goal: 'Quel délai, à partir de maintenant ?',
      miss: 5,
      among: [['Un mois, pour finir l’enquête', 'La déclaration peut être complétée plus tard. Elle ne peut pas attendre.'], ['72 heures, à la CNIL', null], ['Aucun, le compte est fermé', 'Fermer la porte ne fait pas revenir les données.']],
      hints: ['Tu l’as déjà vu, dans la mission sur la fuite.', 'Le délai court dès que l’entreprise sait.', '72 heures, même si tout n’est pas encore compris.'],
    }),
    pick({
      say: 'Dernière ligne du rapport. Un rapport sépare ce qui est prouvé de ce qui est supposé.',
      goal: 'Quelle phrase peux-tu écrire comme un fait ?',
      miss: 5,
      among: [['Un concurrent nous a attaqués', 'Rien ne dit qui est derrière cette adresse. C’est une hypothèse.'], ['Le compte a servi depuis cette adresse', null], ['L’employé a été imprudent', 'C’est un jugement. Le rapport décrit les faits, il n’accuse personne.']],
      hints: ['Laquelle peux-tu montrer dans un journal ?', 'Une adresse n’est pas une personne.', 'Le compte a servi depuis cette adresse : la ligne Accepted le prouve.'],
    }),
  ],
  recap: [
    { term: 'Suivre le fil', text: 'mail, clic, compte, fichier' },
    { term: 'Preuves', text: 'copiées avant de nettoyer' },
    { term: 'Rapport', text: 'des faits, pas des suppositions' },
  ],
  practice: 'sudo journalctl --since "2 hours ago" > incident.txt && sha256sum incident.txt',
  demos: [demo(1508, () => [
    { say: 'Une enquête suit toujours le même chemin. Je le garde sous les yeux.', table: [['Question', 'Où ?'], ['Par où ?', 'le mail'], ['Qui a cliqué ?', 'journal DNS'], ['Qui est entré ?', 'auth.log'], ['Quoi ?', 'COMMAND']] },
    { say: 'Je commence par ce qui est prouvé : les connexions.', cmd: `sudo grep 'Accepted' ${AUTH}`, mark: 'Accepted publickey for lea' },
    { say: 'Avant de toucher à quoi que ce soit, une copie.', cmd: `sudo cp ${AUTH} ${PROOF}/` },
    { say: 'Et son empreinte, dans le même dossier.', cmd: `sudo sha256sum ${PROOF}/auth.log > ${SEALS}` },
    { say: 'Je regarde aussi les clés de chaque compte. Celle de Léa vient de son poste : normal.', cmd: 'sudo cat /home/lea/.ssh/authorized_keys', mark: 'lea@bureau' },
    { say: 'Ici, tout va bien. Dans ton dossier, une clé et un compte ne sont pas à leur place. À toi.' },
  ], { seat: 'serveur', setup: onServer((m, w) => {
    staff(m)
    guarded(m)
    box(m)
    auth(m, ...arrivals(w))
    put(m, '/home/lea/.ssh/authorized_keys', 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIUNsZURlTGVhQXVCdXJlYXVEdVF1YWk5 lea@bureau\n', 'lea', 0o600)
  }) })],
}

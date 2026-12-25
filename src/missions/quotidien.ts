import type { Mission, World } from '../engine/mission'
import { MISSIONS } from '.'

/** Une étape déjà réussie, redemandée un autre jour sans donner la commande : s'en souvenir la fait retenir. */
export type Task = Mission & { /** Le niveau qui l'a apprise. */ from: string }
/** `last` : le dernier jour où chaque tâche a été faite. */
export type Daily = { day: string; picks: string[]; done: string[]; last: Record<string, string>; xp: number }
export const PER_DAY = 3
const XP = 25

/** Niveau, étape, qui parle, ce qui se passe, ce qu'il faut obtenir, et la solution si l'indice d'origine renvoie à la consigne. */
type Row = [from: string, step: number, who: string, say: string, goal: string, solution?: string]
const ROWS: Row[] = [
  ['terminal', 3, 'Inès', 'Un échauffement, sans souris.', 'Crée `vu.txt`, un fichier qui contient le mot ok.'],
  ['disque-plein', 4, 'Nina', 'Disque plein, encore un film ! Il est déjà sur ma clé.', 'Libère la place, puis affiche celle qui reste.'],
  ['fichier-disparu', 1, 'Timo', 'Mon planning de la grue s’est encore envolé !', 'Retrouve `planning-grue.csv` et remets-le dans `Documents`.'],
  ['programme-fige', 2, 'Marc', 'Mon PC souffle comme un cargo. J’ai tout enregistré.', 'Trouve le programme qui prend tout le processeur, et arrête-le.', 'Tape `ps aux`, repère la ligne proche de 100, puis kill et son PID.'],
  ['bon-logiciel', 1, 'Léa', 'On m’a changé mon PC, et VLC n’y est plus.', 'Installe-le depuis la source officielle.'],
  ['mot-de-passe-oublie', 1, 'Léa', 'J’ai encore oublié mon mot de passe. Je suis devant toi, c’est bien moi !', 'Mets-lui en un nouveau, sur son PC.'],
  ['sous-reseau', 3, 'Inès', 'La borne invités a sa propre part du réseau.', 'Quel est le [broadcast] de cette part ?'],
  ['sans-adresse', 2, 'Inès', 'Ton poste s’est réveillé avec une adresse en 169.254.', 'Fais-lui redemander une vraie adresse.'],
  ['nom-perdu', 3, 'Timo', 'La météo ne s’ouvre plus, mais son adresse répond au ping.', 'Donne à ton poste le bon serveur [DNS] : le router.'],
  ['droits', 2, 'Inès', 'Le fichier des salaires est encore ouvert à tous, dans `/srv/partage`.', 'Fais que toi seul puisses le lire et l’écrire.'],
  ['proprietaire', 2, 'Inès', 'Le site ne peut plus écrire dans `/srv/depots`. Son compte : www-data.', 'Rends-lui ce dossier, sans l’ouvrir à tout le monde.'],
  ['compte-de-trop', 1, 'Inès', 'Hugo a quitté l’équipe hier soir.', 'Verrouille son compte, sans rien supprimer.'],
  ['compte-de-trop', 4, 'Inès', 'Un compte support a le numéro 0, comme root. Personne ici ne l’a créé.', 'Supprime ce compte.'],
  ['mot-de-passe', 2, 'Nina', 'Je crois que quelqu’un connaît mon mot de passe…', 'Donne-lui-en un nouveau, sur le serveur.'],
  ['fermer-ssh', 1, 'Inès', 'Ce serveur accepte encore root et les mots de passe en SSH.', 'Ferme les deux, dans `/etc/ssh/sshd_config`.'],
  ['portes-ouvertes', 2, 'Inès', 'Un vieux telnet tourne encore sur ce serveur.', 'Éteins-le, et empêche-le de revenir au démarrage.'],
  ['pare-feu-precis', 1, 'Inès', 'Seule l’administration a besoin de SSH.', 'Ajoute au pare-feu une règle qui l’autorise depuis ton poste seulement.'],
  ['pare-feu-precis', 4, 'Inès', '198.51.100.23 harcèle encore le site.', 'Bloque cette adresse avant toutes les autres règles.'],
  ['sauvegarde', 1, 'Inès', 'Un fichier est abîmé dans `/srv/sauvegardes`. `liste.sha256` dira lequel.', 'Remplace-le par sa copie, rangée dans `/mnt/coffre`.'],
  ['mise-a-jour', 3, 'Inès', 'Des paquets ont pris du retard, dont un dangereux.', 'Installe toutes les corrections.'],
  ['compter', 2, 'Inès', 'La nuit a été agitée. Tout est dans `/var/log/auth.log`.', 'Quelle adresse a raté le plus de connexions ?'],
  ['compter', 5, 'Inès', 'Une adresse essaie des mots de passe sans arrêt, d’après `/var/log/auth.log`.', 'Trouve-la, et bloque-la avant les autres règles.', 'Compte les échecs par adresse, puis tape `sudo ufw insert 1 deny from <adresse>`.'],
  ['est-entre', 4, 'Inès', 'Quelqu’un a deviné le mot de passe de Léa.', 'Coupe son compte, sans perdre les preuves.'],
  ['videur', 1, 'Inès', 'fail2ban dort : rien n’est activé dans `/etc/fail2ban/jail.local`.', 'Réveille-le, et vérifie qu’il a relu son réglage.'],
  ['vague', 4, 'Inès', 'Une seule adresse noie le site. Regarde `/var/log/nginx/access.log`.', 'Trouve-la, et bloque-la avant les autres règles.', 'Compte les visites par adresse, puis tape `sudo ufw insert 1 deny from <adresse>`.'],
  ['tourniquet', 0, 'Inès', 'Le site ralentit. Une machine, ou une foule ? Regarde `/var/log/nginx/access.log`.', 'Combien d’adresses différentes ?', 'Tape `awk \'{print $1}\' /var/log/nginx/access.log | sort -u | wc -l`.'],
  ['chauffe', 2, 'Inès', 'Un programme inconnu occupe le serveur, et il parle à quelqu’un.', 'À quelle adresse est-il connecté ?'],
  ['revient', 4, 'Inès', 'Le mineur est de retour : une tâche de www-data le relance.', 'Supprime la cause, puis arrête le programme.'],
  ['fuite', 1, 'Inès', 'Quelqu’un a téléchargé `clients.csv` sur notre site.', 'Depuis quelle adresse ? Cherche dans `/var/log/nginx/access.log`.'],
  ['fuite', 3, 'Inès', '`clients.csv` traîne encore dans `/var/www/html`, à la vue de tous.', 'Range-le dans `/root`.'],
  ['faux-mail', 2, 'Léa', 'Encore un mail pressé ! Je l’ai mis dans `~/mails/urgent.eml`.', 'À quel [domaine] mène vraiment son lien ?'],
  ['enveloppe', 0, 'Léa', 'Celui-ci dit venir de chez nous : `~/mails/virement.eml`.', 'De quelle adresse IP est-il parti ?'],
  ['qui-a-clique', 2, 'Inès', 'Un mot de passe a été volé. L’intrus arrive d’Internet, pas du bureau.', 'Quel compte utilise-t-il, d’après `/var/log/auth.log` ?', 'Tape `sudo grep \'Accepted\' /var/log/auth.log` : dernière ligne, après for.'],
  ['piece-jointe', 4, 'Inès', 'La fausse facture de `~/quarantaine` existe aussi dans `~/Téléchargements`, sous un autre nom.', 'Lequel ? Son [empreinte], elle, n’a pas changé.'],
  ['photo-bavarde', 0, 'Timo', 'Je peux publier `~/Images/mouillage.jpg` ? On n’y voit que l’eau.', 'Montre-lui : à quelle heure a-t-elle été prise ?'],
  ['preuves', 5, 'Inès', 'L’avocat attend le dossier `/srv/dossier-7`, avec ses empreintes.', 'Quel fichier a changé depuis ?'],
  ['chronologie', 0, 'Inès', 'Un concurrent connaît nos tarifs. sudo note tout dans `/var/log/auth.log`.', 'Quel compte a copié `tarifs.csv` ?', 'Tape `sudo grep \'tarifs\' /var/log/auth.log` : le nom est entre sudo: et TTY.'],
  ['vlan-compta', 0, 'Inès', 'Le switch d’étage a été remplacé : le [VLAN] de la compta a disparu.', 'Recrée-le : numéro 20, nom COMPTA.', 'Depuis ton poste : `ssh admin@switch.quai9.lan`, enable, configure terminal, vlan 20, puis name COMPTA.'],
  ['prises-libres', 0, 'Oda', 'On peut brancher un écran de plus à l’étage ?', 'Combien de prises sont libres sur le switch ?'],
  ['tunnel', 4, 'Nina', 'Le VPN ne répond plus, de chez moi. Il écoute sur le port 51820, en UDP.', 'Ouvre ce port sur le serveur, et rien d’autre.'],
  ['portable-vole', 2, 'Timo', 'J’ai encore oublié mon portable dans le train…', 'Coupe son accès au [VPN], sans gêner les autres.'],
  ['compte-verrouille', 4, 'Léa', 'Mon compte est encore verrouillé. C’est moi : j’ai oublié la majuscule.', 'Rouvre-le, dans l’annuaire.', 'Connecte-toi : `ssh admin@annuaire.quai9.lan`. Puis tape Unlock-ADAccount lea.'],
  ['trop-d-admins', 2, 'Inès', 'Timo est encore administrateur du domaine. Il conduit une grue.', 'Retire-lui ce droit, sans supprimer son compte.'],
  ['depart-arrivee', 1, 'Inès', 'Hugo ne travaille plus ici, mais l’annuaire l’ignore.', 'Désactive son compte, sans l’effacer.'],
  ['journal-windows', 1, 'Inès', 'Un compte est né cette nuit dans l’annuaire. Le numéro de l’événement : 4720.', 'Comment s’appelle ce compte ?'],
  ['arrosage', 0, 'Inès', 'Des échecs cette nuit sur l’annuaire : l’événement 4625.', 'Quelle adresse échoue le plus ?'],
  ['dossiers-partages', 1, 'Marc', 'N’importe qui peut lire les salaires, dans le partage Compta de l’annuaire !', 'Retire « Tout le monde » de ce partage.'],
  ['antivirus-endormi', 1, 'Inès', 'L’antivirus de l’annuaire a encore les yeux fermés.', 'Rallume sa protection en temps réel.'],
  ['siem', 1, 'Inès', 'Quelqu’un a raté des mots de passe sur l’annuaire. Une copie du journal est dans `/var/log/central`.', 'Quelle adresse vient d’Internet ?'],
]

export const TASKS: Task[] = ROWS.map(([from, at, who, say, goal, solution]) => {
  const m = MISSIONS.find((o) => o.id === from)!
  const step = m.steps[at]!
  const demo = m.demos?.findLast((d) => d.step <= at)
  // Reprise au milieu d'un niveau joué sur une autre machine : la connexion ssh est à refaire.
  const solve = step.solve && ((w: World) => { const [door] = m.steps[0]!.solve?.(w) ?? []; const own = step.solve!(w); return at && step.seat !== 'serveur' && typeof door === 'string' && door.startsWith('ssh ') ? [door, ...own] : own })
  return {
    id: `jour/${from}/${at}`, from, title: m.title, xp: XP, server: m.server, setup: m.setup, practice: m.practice, recap: [],
    demos: demo && [{ ...demo, step: 0 }],
    build: (seed) => m.build(seed, at),
    steps: [{ ...step, solve, who, say, goal, hints: solution ? [step.hints[0], step.hints[1], solution] : step.hints }],
  }
})

/** La date du joueur, pas celle de Londres. */
export const today = () => new Date().toLocaleDateString('sv')

/** Trois tâches par jour, parmi les niveaux réussis avant aujourd'hui : un geste se retient mieux après une nuit. D'abord celles qu'on n'a pas vues depuis longtemps, puis les niveaux les moins bien réussis. */
export function draw(daily: Partial<Daily> | undefined, best: Record<string, number>, day: string): Daily {
  const { last = {}, xp = 0 } = daily ?? {}
  // Le tirage ne bouge plus de la journée.
  if (daily?.day === day) return { day, picks: (daily.picks ?? []).filter((id) => TASKS.some((t) => t.id === id)), done: daily.done ?? [], last, xp }
  const picks: string[] = []
  const source = (id: string) => TASKS.find((t) => t.id === id)!.from
  const score = (t: Task) => best[t.from]! / MISSIONS.find((m) => m.id === t.from)!.xp
  // Un ordre qui change chaque jour, pour départager.
  const shuffle = (t: Task) => [...(day + t.id)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
  const pool = TASKS.filter((t) => best[t.from]).sort((a, b) => (last[a.id] ?? '').localeCompare(last[b.id] ?? '') || score(a) - score(b) || shuffle(a) - shuffle(b))
  for (const t of pool) if (picks.length < PER_DAY && !picks.some((id) => source(id) === t.from)) picks.push(t.id)
  return { day, picks, done: [], last, xp }
}

export const finish = (d: Daily, id: string, xp: number): Daily => (d.done.includes(id) ? d : { ...d, done: [...d.done, id], last: { ...d.last, [id]: d.day }, xp: d.xp + xp })

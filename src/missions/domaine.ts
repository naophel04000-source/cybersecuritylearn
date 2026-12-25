import { ADMINS, annuaire, EVERYONE, groupOf, person, personOf, type Domain, type Obj } from '../engine/domain'
import type { Machine } from '../engine/machine'
import type { Mission, World } from '../engine/mission'
import { dir, file } from '../engine/shell/files'
import { ready } from './cloisons'
import type { Demo } from './demo'
import { act, demo, find, pick, put, server, shown, type Setup } from './level'
import { at, clock, dice, foes, hourOf, inside } from './logs'
import { office } from './office'

/** Blue Team, l'annuaire d'une entreprise : un serveur Windows que tous les PC écoutent. Qui le tient tient tout. */
const GO = 'ssh admin@annuaire.quai9.lan'
const DESK = 'L’annuaire, d’abord : `ssh admin@annuaire.quai9.lan`.'
const lab = 'un PC Windows, dans PowerShell'
const lab2 = 'un Windows Server d’essai, gratuit 180 jours'

const ad = (w: World) => (w.net.hosts?.annuaire ?? annuaire(w.net, 'annuaire')).win!
const who = (w: World, id: string) => personOf(ad(w), id)
const members = (w: World, name: string) => groupOf(ad(w), name)?.members ?? []
const onDomain = (prepare: (d: Domain, w: World, m: Machine) => void): Setup => (m, w) => {
  ready(m, w)
  if (m.win) prepare(m.win, w, m)
}
const lesson = (seed: number, beats: Demo['beats'], prepare: Parameters<typeof onDomain>[0] = () => {}) => demo(seed, beats, { setup: onDomain(prepare) })

// ——— Le journal de Windows
const EVENTS: Record<number, string> = {
  1102: 'Le journal d’audit a été effacé.',
  4624: 'L’ouverture de session d’un compte s’est correctement déroulée.',
  4625: 'Échec d’ouverture de session d’un compte.',
  4720: 'Un compte d’utilisateur a été créé',
  4728: 'Un membre a été ajouté à un groupe global',
  4740: 'Un compte d’utilisateur a été verrouillé.',
}
const event = (t: number, Id: number, Account: string, Computer: string, IpAddress: string, about = ''): Obj => ({ TimeCreated: `12/01/2026 ${clock(t)}`, Id, Message: EVENTS[Id] + (about && ` : ${about}`), Account, Computer, IpAddress })
const STAFF: [id: string, host: number][] = [['lea', 151], ['nina', 152], ['timo', 153], ['oda', 154], ['marc', 155]]
/** Un matin normal : chacun ouvre sa session sur son PC. */
const morning = (w: World) => STAFF.map(([id, host], i) => event(at(7, 41 + i * 4, i * 11), 4624, id, `PC-${id.toUpperCase()}`, inside(w, host)))
const seen = (id: number) => `Get-WinEvent -FilterHashtable @{LogName='Security'; Id=${id}}`
/** Hugo est parti en août : son compte, lui, est resté. */
const hugo = (d: Domain) => {
  d.users.splice(2, 0, person('hugo', 'Hugo', 'Ancien technicien', 'Informatique', { LastLogonDate: '01/08/2025 17:32:00', PasswordLastSet: '12/03/2024 09:00:00' }))
  groupOf(d, 'Informatique')!.members.push('hugo')
}

export const powershell: Mission = {
  id: 'powershell',
  title: 'Un autre terminal',
  xp: 120,
  build: (seed) => office(seed),
  setup: onDomain((d) => { d.services.find((s) => s.Name === 'W32Time')!.Status = 'Stopped' }),
  steps: [
    act({
      say: 'Presque toutes les entreprises ont un serveur Windows. Le nôtre s’appelle Annuaire.',
      goal: 'Connecte-toi : `ssh admin@annuaire.quai9.lan`.',
      hints: ['Comme pour le serveur Linux, avec un autre nom.', 'admin, puis @, puis annuaire.quai9.lan.', 'Tape `ssh admin@annuaire.quai9.lan`.'],
      solve: () => [GO],
      done: (a) => (a.machine.win ? null : ''),
    }),
    find({
      say: 'Ici, le terminal est PowerShell. Une commande s’écrit Verbe-Nom : Get veut dire « montre ».',
      goal: 'Un service est arrêté. Lequel ? `Get-Service`',
      hints: ['La première colonne donne l’état : Running, ou Stopped.', 'Cherche la seule ligne Stopped, puis lis la colonne Name.', 'Tape `Get-Service` : le nom commence par W32.'],
      solve: () => ['Get-Service'],
      value: () => ['W32Time', 'Temps Windows'],
      wrong: 'La ligne marquée Stopped, colonne Name.',
    }),
    act({
      say: 'Le tube `|` passe ici des lignes à colonnes. On filtre sur une colonne, sans découper de texte.',
      goal: 'N’affiche que les services arrêtés : `Get-Service | Where-Object Status -eq Stopped`.',
      hints: ['-eq veut dire : égal à.', 'La colonne, la comparaison, la valeur.', 'Tape `Get-Service | Where-Object Status -eq Stopped`.'],
      solve: () => ['Get-Service | Where-Object Status -eq Stopped'],
      done: (a, w) => (ad(w).services.every((s) => s.Status === 'Running') ? null : shown(a, 'Stopped') && !shown(a, 'Running') ? null : ''),
    }),
    act({
      say: 'Ce service règle l’heure du serveur. Sans heure juste, ses [journaux] ne prouvent plus rien.',
      goal: 'Démarre-le avec `Start-Service`.',
      hints: ['Un verbe, un nom, puis le service.', 'Le service s’appelle W32Time.', 'Tape `Start-Service W32Time`.'],
      solve: () => ['Start-Service W32Time'],
      done: (_, w) => (ad(w).services.find((s) => s.Name === 'W32Time')!.Status === 'Running' ? null : ''),
    }),
    find({
      say: 'Les fichiers aussi ont leur commande. `cat` marche encore, mais son vrai nom est `Get-Content`.',
      goal: 'Dans lisez-moi.txt, quel est le nom du domaine ?',
      hints: ['Le fichier est dans ton dossier.', 'Get-Content, une espace, puis le fichier.', 'Tape `Get-Content lisez-moi.txt`.'],
      solve: () => ['Get-Content lisez-moi.txt'],
      value: () => 'quai9.lan',
      wrong: 'La ligne qui commence par Domaine.',
    }),
  ],
  recap: [
    { term: 'Verbe-Nom', text: 'Get montre, Set change, New crée' },
    { term: 'Where-Object', text: 'le grep de PowerShell, par colonne' },
    { term: 'Get-Help', text: 'explique n’importe quelle commande' },
  ],
  practice: 'Get-Service | Where-Object Status -eq Stopped',
  lab,
  demos: [lesson(1601, () => [
    { say: 'Le serveur Windows accepte aussi SSH.', cmd: GO, spot: 'annuaire' },
    { say: 'L’invite commence par PS, et le chemin par C: avec des barres à l’envers.', cmd: 'whoami', mark: 'quai9\\admin' },
    { say: 'Perdu ? Get-Help explique une commande et donne un exemple.', cmd: 'Get-Help Get-Service', mark: 'Exemple' },
    { say: 'Je liste mon dossier. ls et dir marchent aussi.', cmd: 'Get-ChildItem', mark: 'lisez-moi.txt' },
    { say: 'Les services, en colonnes.', cmd: 'Get-Service', mark: 'DisplayName' },
    { say: 'Je garde une seule ligne : celle dont la colonne Name vaut DNS.', cmd: 'Get-Service | Where-Object Name -eq DNS', mark: 'Serveur DNS' },
    { say: 'Les majuscules ne comptent pas, et Tab complète les noms.', cmd: 'get-service dns', mark: 'Running' },
  ])],
}

export const annuaireNiveau: Mission = {
  id: 'annuaire',
  title: 'L’annuaire',
  xp: 130,
  build: (seed) => office(seed),
  setup: onDomain(hugo),
  steps: [
    find({
      say: 'L’[Active Directory] connaît chaque personne. Un seul compte ouvre tous les PC du [domaine Windows].',
      goal: 'Combien de comptes existe-t-il ? `(Get-ADUser -Filter *).Count`',
      hints: [DESK, 'Les parenthèses d’abord, puis .Count compte les résultats.', 'Tape `(Get-ADUser -Filter *).Count` : il y en a 8.'],
      solve: () => [GO, '(Get-ADUser -Filter *).Count'],
      value: (w) => String(ad(w).users.length),
      wrong: 'Le nombre que la commande affiche, rien d’autre.',
    }),
    find({
      say: 'Chaque compte a une fiche. Par défaut, elle est courte : on demande les colonnes en plus.',
      goal: 'Quel est le métier de Nina ? `Get-ADUser nina -Properties Title`',
      hints: ['Title, en anglais, c’est l’intitulé du poste.', 'La dernière ligne de sa fiche.', 'Tape `Get-ADUser nina -Properties Title`.'],
      solve: () => ['Get-ADUser nina -Properties Title'],
      value: () => 'Livraisons',
      wrong: 'Lis la ligne Title.',
    }),
    find({
      say: 'Un droit ne se donne pas à une personne, mais à un groupe. Changer de poste, c’est changer de groupe.',
      goal: 'Quel groupe donne ses droits à Léa ? `Get-ADPrincipalGroupMembership lea`',
      hints: ['Tout le monde est dans Utilisateurs du domaine.', 'L’autre groupe est le sien.', 'Tape `Get-ADPrincipalGroupMembership lea` et lis la deuxième ligne.'],
      solve: () => ['Get-ADPrincipalGroupMembership lea'],
      value: () => 'Compta',
      wrong: (v) => (/utilisateurs/.test(v) ? 'Celui-là contient tout le monde. L’autre ?' : 'La colonne Name, deuxième ligne.'),
    }),
    find({
      say: 'La question marche aussi dans l’autre sens.',
      goal: 'Qui d’autre est dans ce groupe ? `Get-ADGroupMember Compta`',
      hints: ['Ils sont deux.', 'Léa, et une autre personne.', 'Tape `Get-ADGroupMember Compta` : c’est le directeur.'],
      solve: () => ['Get-ADGroupMember Compta'],
      value: () => 'marc',
      wrong: 'Deux lignes : Léa, et l’autre.',
    }),
    act({
      say: 'Nina aide la compta ce mois-ci. Elle a besoin de leur dossier, pas d’un compte de plus.',
      goal: 'Ajoute-la au groupe : `Add-ADGroupMember Compta nina`.',
      hints: ['D’abord le groupe, ensuite la personne.', 'Vérifie avec Get-ADGroupMember.', 'Tape `Add-ADGroupMember Compta nina`.'],
      solve: () => ['Add-ADGroupMember Compta nina'],
      done: (_, w) => (members(w, ADMINS).includes('nina') ? 'Tu viens d’en faire une administratrice de tout le domaine ! Retire-la : `Remove-ADGroupMember "Admins du domaine" nina`.' : members(w, 'Compta').includes('nina') ? null : ''),
    }),
  ],
  recap: [
    { term: 'Active Directory', text: 'comptes, PC et groupes, au même endroit' },
    { term: 'Groupe', text: 'le droit suit le métier, pas la personne' },
    { term: 'Fin du mois', text: 'un droit prêté se reprend' },
  ],
  practice: 'Get-LocalGroupMember Administrateurs',
  lab,
  demos: [lesson(1611, () => [
    { say: 'Je me connecte à l’annuaire.', cmd: GO },
    { say: 'Tous les comptes. Beaucoup de texte : je choisis mes colonnes.', cmd: 'Get-ADUser -Filter * | Format-Table Name, SamAccountName, Enabled', mark: 'SamAccountName' },
    { say: 'La fiche de Timo.', cmd: 'Get-ADUser timo', mark: 'DistinguishedName' },
    { say: 'Une colonne de plus, sur demande.', cmd: 'Get-ADUser timo -Properties Title', mark: 'Grutier' },
    { say: 'Ses groupes, donc ses droits.', cmd: 'Get-ADPrincipalGroupMembership timo', mark: 'Quai' },
    { say: 'Et qui partage ces droits avec lui.', cmd: 'Get-ADGroupMember Quai', mark: 'Oda' },
  ])],
}

export const compteVerrouille: Mission = {
  id: 'compte-verrouille',
  title: 'Compte verrouillé',
  xp: 140,
  build: (seed) => office(seed),
  setup: onDomain((d, w) => {
    Object.assign(personOf(d, 'lea')!, { LockedOut: true, LastLogonDate: '09/01/2026 17:04:00' })
    const pc = inside(w, 151)
    d.events = [...morning(w).filter((e) => e.Account !== 'lea'), ...[0, 1, 2, 3, 4].map((i) => event(at(8, 2, i * 13), 4625, 'lea', 'PC-LEA', pc)), event(at(8, 2, 53), 4740, 'lea', 'PC-LEA', pc)]
  }),
  steps: [
    find({
      who: 'Léa',
      say: '« Bonjour, mon PC refuse mon mot de passe. Il dit que mon compte est verrouillé. »',
      goal: 'Vérifie : quel compte est verrouillé ? `Search-ADAccount -LockedOut`',
      hints: [DESK, 'LockedOut veut dire : enfermé dehors.', 'Tape `Search-ADAccount -LockedOut` : c’est bien celui de Léa.'],
      solve: () => [GO, 'Search-ADAccount -LockedOut'],
      value: () => 'lea',
      wrong: 'Une seule ligne s’affiche : lis le nom.',
    }),
    find({
      say: 'L’annuaire bloque un compte tout seul après trop d’erreurs. C’est une règle du domaine.',
      goal: 'Après combien d’essais ? `Get-ADDefaultDomainPasswordPolicy`',
      hints: ['Lockout : blocage. Threshold : seuil.', 'Lis LockoutThreshold.', 'Tape `Get-ADDefaultDomainPasswordPolicy` : le seuil est 5.'],
      solve: () => ['Get-ADDefaultDomainPasswordPolicy'],
      value: () => '5',
      wrong: (v) => (v === '12' ? '12, c’est la longueur minimale. Cherche LockoutThreshold.' : 'La ligne LockoutThreshold.'),
    }),
    find({
      say: 'Avant de débloquer, une question : est-ce bien elle ? Windows note chaque échec sous le numéro 4625.',
      goal: 'De quel PC viennent-ils ? `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4625} | Format-Table TimeCreated, Account, Computer`',
      hints: ['La commande est longue : Security est le journal, 4625 le numéro.', 'Lis la colonne Computer.', 'Recopie la commande : les cinq lignes donnent le même PC, PC-LEA.'],
      solve: () => [`${seen(4625)} | Format-Table TimeCreated, Account, Computer`],
      value: () => ['PC-LEA', 'lea'],
      wrong: 'La colonne Computer, la même sur chaque ligne.',
    }),
    pick({
      say: 'Cinq essais en une minute, un lundi à 8 h, depuis son propre PC.',
      goal: 'Que s’est-il passé ?',
      among: [['Un robot l’attaque depuis Internet', 'Il viendrait d’ailleurs, pas de son propre bureau.'], ['Elle s’est trompée après le week-end', null], ['Son mot de passe a été volé', 'Un voleur l’aurait tapé juste, du premier coup.']],
      hints: ['Le bon PC, à la bonne heure.', 'Un voleur ne se trompe pas cinq fois.', 'Une simple erreur, après le week-end.'],
    }),
    act({
      say: 'Rien d’inquiétant : tu peux lui rouvrir la porte. Son mot de passe, lui, ne change pas.',
      goal: 'Déverrouille son compte : `Unlock-ADAccount lea`.',
      hints: ['Unlock : déverrouiller.', 'Le verbe, le nom, puis le compte.', 'Tape `Unlock-ADAccount lea`.'],
      solve: () => ['Unlock-ADAccount lea'],
      done: (_, w) => (who(w, 'lea')?.LockedOut ? '' : who(w, 'lea')?.Enabled ? null : 'Déverrouillé, mais désactivé : `Enable-ADAccount lea`.'),
    }),
  ],
  recap: [
    { term: 'Verrouillage', text: 'il casse la force brute' },
    { term: '4625', text: 'échec ; 4740 : compte verrouillé' },
    { term: 'D’abord le PC', text: 'l’origine des échecs raconte l’histoire' },
  ],
  practice: 'net accounts',
  lab,
  demos: [lesson(1621, () => [
    { say: 'Oda n’entre plus. Je me connecte à l’annuaire.', cmd: GO },
    { say: 'Verrouillé n’est pas désactivé : Enabled reste à True.', cmd: 'Search-ADAccount -LockedOut', mark: 'Oda' },
    { say: 'Le journal Security garde tout. 4740 : un compte vient d’être verrouillé.', cmd: seen(4740), mark: '4740' },
    { say: 'Trop court. Je choisis les colonnes qui m’intéressent.', cmd: `${seen(4625)} | Format-Table TimeCreated, Account, Computer`, mark: 'PC-ODA' },
    { say: 'Tout vient de son bureau, à 7 h 58. Je déverrouille.', cmd: 'Unlock-ADAccount oda' },
    { say: 'Plus personne dans la liste.', cmd: 'Search-ADAccount -LockedOut' },
  ], (d, w) => {
    Object.assign(personOf(d, 'oda')!, { LockedOut: true, LastLogonDate: '09/01/2026 16:48:00' })
    d.events = [0, 1, 2, 3, 4].map((i) => event(at(7, 58, i * 9), 4625, 'oda', 'PC-ODA', inside(w, 154))).concat(event(at(7, 58, 40), 4740, 'oda', 'PC-ODA', inside(w, 154)))
  })],
}

const keepers = (w: World) => ['admin', 'ines'].find((id) => !members(w, ADMINS).includes(id))
const orphan = (w: World) => (keepers(w) ? `Plus personne pour administrer : \`Add-ADGroupMember "Admins du domaine" ${keepers(w)}\`.` : null)
export const tropDAdmins: Mission = {
  id: 'trop-d-admins',
  title: 'Trop d’administrateurs',
  xp: 140,
  build: (seed) => office(seed),
  setup: onDomain((d) => { groupOf(d, ADMINS)!.members.push('marc', 'timo') }),
  steps: [
    find({
      say: 'Un administrateur du domaine peut tout, sur tous les PC. Voler son compte, c’est voler l’entreprise.',
      goal: 'Combien sont-ils ? `Get-ADGroupMember "Admins du domaine"`',
      hints: [DESK, 'Un nom avec des espaces se met entre guillemets.', 'Tape `Get-ADGroupMember "Admins du domaine"` et compte : ils sont 4.'],
      solve: () => [GO, `Get-ADGroupMember "${ADMINS}"`],
      value: (w) => String(members(w, ADMINS).length),
      wrong: 'Compte les lignes sous les tirets.',
    }),
    pick({
      say: 'Toi et Inès administrez les serveurs. Marc dirige l’entreprise. Timo conduit la grue.',
      goal: 'Qui doit rester dans ce groupe ?',
      among: [['Toi, Inès et Marc : c’est le chef', 'Diriger ne demande pas d’installer des serveurs. Et son compte est le plus visé.'], ['Toi et Inès', null], ['Tout le monde, c’est plus simple', 'Alors le premier mail piégé donne tout à l’attaquant.']],
      hints: ['Qui en a besoin pour travailler ?', 'Le titre ne compte pas, le travail oui.', 'Ceux qui administrent : toi et Inès.'],
    }),
    act({
      say: 'C’est le [moindre privilège]. Commence par Timo : il avait installé un logiciel, en 2023.',
      goal: 'Retire-le : `Remove-ADGroupMember "Admins du domaine" timo`.',
      hints: ['PowerShell demande de confirmer : réponds O.', 'Le compte reste : il perd seulement ce groupe.', 'Tape `Remove-ADGroupMember "Admins du domaine" timo`, puis O.'],
      solve: () => [`Remove-ADGroupMember "${ADMINS}" timo`, 'O'],
      done: (_, w) => orphan(w) ?? (members(w, ADMINS).includes('timo') ? '' : who(w, 'timo') ? null : 'Tu as supprimé tout son compte ! Recommence ce niveau : il en a besoin pour travailler.'),
    }),
    act({
      say: 'À Marc, maintenant. Il gardera son dossier de direction.',
      goal: 'Retire Marc du même groupe.',
      hints: ['La même commande, un autre compte.', 'Son compte s’appelle marc.', 'Tape `Remove-ADGroupMember "Admins du domaine" marc`, puis O.'],
      solve: () => [`Remove-ADGroupMember "${ADMINS}" marc`, 'O'],
      done: (_, w) => orphan(w) ?? (members(w, ADMINS).includes('marc') ? '' : members(w, 'Direction').includes('marc') ? null : 'Il a aussi perdu Direction. Rends-lui : `Add-ADGroupMember Direction marc`.'),
    }),
    pick({
      who: 'Marc',
      say: '« Je n’arrive plus à installer mon imprimante. Remets-moi admin, juste pour aujourd’hui. »',
      goal: 'Que réponds-tu ?',
      among: [['D’accord, juste aujourd’hui', 'Le provisoire dure des années. Timo, c’était « juste » en 2023.'], ['Je te donne mon mot de passe', 'Un mot de passe d’administrateur ne se prête jamais.'], ['Je viens l’installer avec toi', null]],
      hints: ['Il a besoin d’une imprimante, pas d’un pouvoir.', 'Qui a le droit de l’installer ?', 'Toi. Tu l’installes, et il ne change pas de groupe.'],
    }),
  ],
  recap: [
    { term: 'Admins du domaine', text: 'le groupe le plus dangereux' },
    { term: 'Moindre privilège', text: 'le besoin, pas le titre' },
    { term: 'Deux comptes', text: 'un pour administrer, un autre pour les mails' },
  ],
  practice: 'Get-LocalGroupMember Administrateurs',
  lab,
  demos: [lesson(1631, () => [
    { say: 'Oda a changé de métier, mais elle a gardé un ancien groupe.', cmd: GO },
    { say: 'La voilà dans la compta. Elle n’y travaille plus.', cmd: 'Get-ADGroupMember Compta', mark: 'Oda' },
    { say: 'Remove retire. Ici, seulement du groupe : le compte reste.', cmd: 'Remove-ADGroupMember Compta oda', mark: 'Confirmer' },
    { say: 'Il demande avant d’agir. O, comme oui.', cmd: 'O' },
    { say: 'Je vérifie le groupe.', cmd: 'Get-ADGroupMember Compta', mark: 'Léa' },
    { say: 'Et la personne : son compte est toujours actif.', cmd: 'Get-ADUser oda', mark: 'True' },
  ], (d) => { groupOf(d, 'Compta')!.members.push('oda') })],
}

export const departArrivee: Mission = {
  id: 'depart-arrivee',
  title: 'Un départ, une arrivée',
  xp: 160,
  build: (seed) => office(seed),
  setup: onDomain(hugo),
  steps: [
    find({
      say: 'Un compte que personne n’utilise, personne ne le surveille. Les attaquants adorent.',
      goal: 'Qui n’est pas venu depuis des mois ? `Search-ADAccount -AccountInactive`',
      hints: [DESK, 'Lis la colonne LastLogonDate : la dernière visite.', 'Tape `Search-ADAccount -AccountInactive` : c’est l’ancien technicien.'],
      solve: () => [GO, 'Search-ADAccount -AccountInactive'],
      value: () => 'hugo',
      wrong: 'Une seule ligne s’affiche : lis le nom.',
    }),
    act({
      say: 'Hugo est parti en août. On désactive son compte au lieu de l’effacer : son histoire reste.',
      goal: 'Désactive-le : `Disable-ADAccount hugo`.',
      hints: ['Disable : désactiver.', 'Le compte existe encore, mais il n’ouvre plus rien.', 'Tape `Disable-ADAccount hugo`.'],
      solve: () => ['Disable-ADAccount hugo'],
      done: (_, w) => (!who(w, 'hugo') ? 'Effacé : son histoire aussi. Pour l’exercice, recommence le niveau et désactive-le.' : who(w, 'hugo')!.Enabled ? '' : null),
    }),
    act({
      say: 'Si quelqu’un le réactive un jour par erreur, il ne doit retrouver aucun droit.',
      goal: 'Retire Hugo de son groupe. `Get-ADPrincipalGroupMembership hugo` te dit lequel.',
      hints: ['Tu l’as déjà fait pour Timo.', 'Remove-ADGroupMember, le groupe, puis hugo.', 'Tape `Remove-ADGroupMember Informatique hugo`, puis O.'],
      solve: () => ['Remove-ADGroupMember Informatique hugo', 'O'],
      done: (_, w) => (!members(w, 'Informatique').includes('ines') || !members(w, 'Informatique').includes('admin') ? 'Inès et toi devez rester dans Informatique. Remets-les avec Add-ADGroupMember.' : members(w, 'Informatique').includes('hugo') ? '' : null),
    }),
    act({
      say: 'Sami arrive au quai. Un compte neuf naît sans mot de passe, donc désactivé.',
      goal: 'Crée-le : `New-ADUser Sami`. Donne-lui un mot de passe, puis active-le.',
      hints: ['Pour le mot de passe : `Set-ADAccountPassword sami -Reset`. Il faut 12 caractères variés.', 'Pour l’activer : Enable-ADAccount.', 'Tape les trois : New-ADUser Sami, Set-ADAccountPassword sami -Reset, Enable-ADAccount sami.'],
      solve: () => ['New-ADUser Sami', 'Set-ADAccountPassword sami -Reset', 'Quai-Ouest-2026', 'Quai-Ouest-2026', 'Enable-ADAccount sami'],
      done: (_, w) => (who(w, 'sami')?.Enabled ? null : ''),
    }),
    act({
      say: 'Toi aussi, tu connais ce mot de passe. Il ne doit servir qu’une fois.',
      goal: 'Oblige Sami à en choisir un : `Set-ADUser sami -ChangePasswordAtLogon $true`.',
      hints: ['At logon : à la prochaine ouverture de session.', '$true veut dire oui, $false non.', 'Tape `Set-ADUser sami -ChangePasswordAtLogon $true`.'],
      solve: () => ['Set-ADUser sami -ChangePasswordAtLogon $true'],
      done: (_, w) => (who(w, 'sami')?.ChangePasswordAtLogon ? null : who(w, 'sami') ? '' : 'Sami n’a pas encore de compte : `New-ADUser Sami`.'),
    }),
    act({
      say: 'Dernière chose : ses droits. Sami rejoint l’équipe du quai.',
      goal: 'Mets Sami dans le bon groupe.',
      hints: ['Le groupe s’appelle Quai.', 'Add-ADGroupMember : le groupe, puis le compte.', 'Tape `Add-ADGroupMember Quai sami`.'],
      solve: () => ['Add-ADGroupMember Quai sami'],
      done: (_, w) => { const more = ad(w).groups.find((g) => g.Name !== 'Quai' && g.members.includes('sami')); return more ? `Sami n’a rien à faire dans « ${more.Name} ». Retire ce droit.` : members(w, 'Quai').includes('sami') ? null : who(w, 'sami') ? '' : 'Sami n’a pas encore de compte : `New-ADUser Sami`.' },
    }),
  ],
  recap: [
    { term: 'Départ', text: 'désactiver, retirer les groupes, garder l’histoire' },
    { term: 'Arrivée', text: 'un compte, un groupe, rien de plus' },
    { term: 'Premier mot de passe', text: 'il ne sert qu’une fois' },
  ],
  practice: 'Get-LocalUser',
  lab,
  demos: [lesson(1641, () => [
    { say: 'Une stagiaire, Awa, passe deux semaines au quai.', cmd: GO },
    { say: 'New crée. Le nom suffit : le compte s’appellera awa.', cmd: 'New-ADUser Awa' },
    { say: 'Un mot de passe provisoire. Il ne s’affiche pas quand je le tape.', cmd: 'Set-ADAccountPassword awa -Reset' },
    { say: 'Long, avec majuscule, chiffre et signe.', cmd: 'Mouette-Grise-7' },
    { say: 'Une deuxième fois, pour éviter une faute.', cmd: 'Mouette-Grise-7' },
    { say: 'Le compte peut maintenant s’ouvrir.', cmd: 'Enable-ADAccount awa' },
    { say: 'Fin du stage : je le ferme, sans l’effacer.', cmd: 'Disable-ADAccount awa' },
    { say: 'Enabled : False. Il existe, mais n’ouvre plus rien.', cmd: 'Get-ADUser awa', mark: 'False' },
  ])],
}

export const reglePourTous: Mission = {
  id: 'regle-pour-tous',
  title: 'La règle pour tous',
  xp: 150,
  build: (seed) => office(seed),
  setup: onDomain((d) => {
    Object.assign(d.policy, { MinPasswordLength: 6, LockoutThreshold: 0 })
    d.gpos.find((g) => g.DisplayName === 'Clés USB')!.GpoStatus = 'AllSettingsDisabled'
  }),
  steps: [
    find({
      say: 'Inutile de sermonner chacun : l’annuaire peut refuser les mots de passe trop faibles.',
      goal: 'Quelle longueur exige-t-il aujourd’hui ? `Get-ADDefaultDomainPasswordPolicy`',
      hints: [DESK, 'Length : longueur.', 'Tape `Get-ADDefaultDomainPasswordPolicy` et lis MinPasswordLength.'],
      solve: () => [GO, 'Get-ADDefaultDomainPasswordPolicy'],
      value: () => '6',
      wrong: 'La ligne MinPasswordLength.',
    }),
    act({
      say: 'Six caractères : quelques minutes pour un ordinateur. On passe à douze, pour tout le domaine.',
      goal: '`Set-ADDefaultDomainPasswordPolicy quai9.lan -MinPasswordLength 12`',
      hints: ['Get lit, Set change. Il faut nommer le domaine.', 'Le domaine, puis le réglage, puis sa valeur.', 'Recopie la commande de la consigne, en entier.'],
      solve: () => ['Set-ADDefaultDomainPasswordPolicy quai9.lan -MinPasswordLength 12'],
      done: (_, w) => { const n = ad(w).policy.MinPasswordLength; return n >= 12 && n <= 20 ? null : n > 20 ? `${n} caractères ? Tout le monde va l’écrire sur un papier. Mets 12.` : n === 6 ? '' : `${n}, c’est encore court. Mets 12.` },
    }),
    act({
      say: 'LockoutThreshold vaut 0 : jamais de blocage. Un robot peut essayer toute la nuit.',
      goal: 'Bloque un compte après 5 essais, avec `-LockoutThreshold`.',
      hints: ['La même commande, un autre réglage.', 'Le domaine, -LockoutThreshold, puis 5.', 'Tape `Set-ADDefaultDomainPasswordPolicy quai9.lan -LockoutThreshold 5`.'],
      solve: () => ['Set-ADDefaultDomainPasswordPolicy quai9.lan -LockoutThreshold 5'],
      done: (_, w) => { const n = ad(w).policy.LockoutThreshold; return n >= 3 && n <= 10 ? null : n === 0 ? '' : n < 3 ? 'Trop strict : une faute de frappe, et ton téléphone sonne. Mets 5.' : `${n} essais, c’est beaucoup pour un humain. Mets 5.` },
    }),
    pick({
      who: 'Marc',
      say: '« Et si on obligeait tout le monde à changer de mot de passe chaque mois ? »',
      goal: 'Que lui réponds-tu ?',
      among: [['Oui, plus on change, plus on est sûr', 'Les gens écrivent Marine1, puis Marine2. L’attaquant devine la suite.'], ['Non : seulement s’il a fuité', null], ['Oui, mais chaque semaine', 'Alors ils finiront tous sur un papier, sous le clavier.']],
      hints: ['Que font les gens qui doivent changer souvent ?', 'Ils ajoutent un chiffre à la fin.', 'Long, et changé seulement s’il a fuité : c’est aussi l’avis de l’ANSSI.'],
    }),
    find({
      say: 'Une [GPO] envoie un réglage à tous les PC, sans se déplacer : écran, pare-feu, clés USB…',
      goal: 'Laquelle est éteinte ? `Get-GPO -All`',
      hints: ['Compare la colonne GpoStatus.', 'Disabled : désactivé.', 'Tape `Get-GPO -All` : une seule ligne dit AllSettingsDisabled.'],
      solve: () => ['Get-GPO -All'],
      value: () => ['Clés USB', 'usb', 'cle usb'],
      wrong: 'Celle dont l’état contient Disabled.',
    }),
  ],
  recap: [
    { term: 'Longueur', text: 'elle compte plus que les signes bizarres' },
    { term: 'Verrouillage', text: 'entre 3 et 10 essais' },
    { term: 'GPO', text: 'un réglage, tous les PC' },
  ],
  practice: 'net accounts',
  lab,
  demos: [lesson(1651, () => [
    { say: 'La règle des mots de passe est dans l’annuaire.', cmd: GO },
    { say: 'Longueur, blocage, durée : tout est là.', cmd: 'Get-ADDefaultDomainPasswordPolicy', mark: 'LockoutThreshold' },
    { say: 'Je change un seul réglage. Les autres ne bougent pas.', cmd: 'Set-ADDefaultDomainPasswordPolicy quai9.lan -LockoutThreshold 8' },
    { say: 'Set ne dit rien quand tout va bien. Je relis donc.', cmd: 'Get-ADDefaultDomainPasswordPolicy', mark: '8' },
    { say: 'Les GPO : des réglages rangés par thème.', cmd: 'Get-GPO -All', mark: 'Verrouillage écran' },
    { say: 'Un PC les relit de temps en temps, ou tout de suite sur demande.', cmd: 'gpupdate /force', mark: 'terminée sans erreur' },
  ])],
}

const GHOST = 'support-it'
const ghost = (d: Domain) => d.users.push(person(GHOST, 'Support IT', '', 'Users', { Created: '12/01/2026 02:41:07', PasswordLastSet: '12/01/2026 02:41:09', LastLogonDate: '12/01/2026 02:44:31' }))
const slips = (w: World) => dice(w)(3, 7)
export const journalWindows: Mission = {
  id: 'journal-windows',
  title: 'Le journal de Windows',
  xp: 150,
  build: (seed) => office(seed),
  setup: onDomain((d, w) => {
    ghost(d)
    d.events = [
      ...morning(w), ...Array.from({ length: slips(w) }, (_, i) => { const [id, host] = STAFF[i % 3]!; return event(at(7, 40 + i * 3, 30), 4625, id, `PC-${id.toUpperCase()}`, inside(w, host)) }),
      event(at(2, 38, 12), 4624, 'ines', 'PC-ACCUEIL', inside(w, 156)), event(at(2, 41, 7), 4720, 'ines', 'PC-ACCUEIL', inside(w, 156), GHOST),
    ]
  }),
  steps: [
    find({
      say: 'Windows donne un numéro à chaque événement. 4624 : une entrée. 4625 : un échec.',
      goal: 'Combien d’échecs aujourd’hui ? `(Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4625}).Count`',
      hints: [DESK, 'Le même .Count que pour les comptes.', 'Recopie la commande, parenthèses comprises.'],
      solve: () => [GO, `(${seen(4625)}).Count`],
      value: (w) => String(slips(w)),
      wrong: 'Le nombre affiché par la commande.',
    }),
    find({
      say: 'Quelques fautes de frappe, rien de grave. Un autre numéro compte plus : 4720, un compte créé.',
      goal: 'Quel compte est né cette nuit ?',
      hints: ['La même commande, avec 4720 à la place de 4625.', 'Cette fois sans les parenthèses ni .Count : on veut lire la ligne.', 'Tape `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4720}` et lis la fin du message.'],
      solve: () => [seen(4720)],
      value: () => [GHOST, 'support it'],
      wrong: 'Le nom est à la fin du message, après « a été créé ».',
    }),
    find({
      say: 'Aucun ticket ne demande ce compte. Un événement a plus de colonnes que le tableau n’en montre.',
      goal: 'Qui l’a créé ? Ajoute `| Format-List` à la commande.',
      hints: ['Flèche du haut : la commande revient, il reste à la compléter.', 'Format-List montre toutes les colonnes. Lis Account.', 'Tape `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4720} | Format-List`.'],
      solve: () => [`${seen(4720)} | Format-List`],
      value: () => 'ines',
      wrong: (v) => (/accueil/.test(v) ? 'Ça, c’est le PC. Quel compte ?' : 'La ligne Account.'),
    }),
    pick({
      say: 'Inès, à 2 h 41, depuis le PC de l’accueil. Elle dormait chez elle.',
      goal: 'Que s’est-il passé ?',
      among: [['Inès a menti', 'Un journal montre un compte, pas une personne. Ne l’accuse pas.'], ['Quelqu’un s’est servi de son compte', null], ['L’horloge du serveur est fausse', 'Les entrées du matin sont à la bonne heure, elles.']],
      hints: ['Le journal dit quel compte, pas quelle personne.', 'Qui peut taper le mot de passe d’Inès ?', 'Quelqu’un le connaît, et s’en est servi depuis l’accueil.'],
    }),
    act({
      say: 'On coupe d’abord le compte inconnu. Il reste là, comme preuve.',
      goal: 'Désactive `support-it`.',
      hints: ['La commande qui a fermé le compte de Hugo.', 'Disable, pas Remove : on garde la preuve.', 'Tape `Disable-ADAccount support-it`.'],
      solve: () => [`Disable-ADAccount ${GHOST}`],
      done: (_, w) => (!who(w, GHOST) ? 'Effacé, et la preuve avec. Recommence le niveau : désactive-le seulement.' : who(w, GHOST)!.Enabled ? (who(w, 'ines')!.Enabled ? '' : 'Tu as fermé le compte d’Inès. Rouvre-le, et ferme support-it.') : null),
    }),
  ],
  recap: [
    { term: '4624 / 4625', text: 'entrée / échec' },
    { term: '4720', text: 'un compte vient de naître' },
    { term: '1102', text: 'journal effacé : toujours suspect' },
  ],
  practice: 'Get-WinEvent -LogName System -MaxEvents 10',
  lab,
  demos: [lesson(1661, (w) => [
    { say: 'Le journal Security, sur l’annuaire, voit passer tout le monde.', cmd: GO },
    { say: 'Les trois derniers événements.', cmd: 'Get-WinEvent -LogName Security -MaxEvents 3', mark: '4624' },
    { say: 'Je filtre par numéro. 4728 : quelqu’un est entré dans un groupe.', cmd: seen(4728), mark: '4728' },
    { say: 'Tout voir d’un événement : qui, depuis quel PC, quelle adresse.', cmd: `${seen(4728)} | Format-List`, mark: 'PC-ODA' },
    { say: 'Et combien d’entrées ce matin ? Je compte.', cmd: `(${seen(4624)}).Count`, mark: String(morning(w).length) },
  ], (d, w) => { d.events = [...morning(w), event(at(8, 40), 4728, 'admin', 'PC-ODA', inside(w, 154), 'oda dans Quai')] })],
}

const VICTIM = 'nina'
export const arrosage: Mission = {
  id: 'arrosage',
  title: 'L’arrosage',
  xp: 170,
  build: (seed) => office(seed),
  setup: onDomain((d, w) => {
    const [foe] = foes(w)
    d.events = [
      ...morning(w), ...[0, 1].map((i) => event(at(7, 40, i * 20), 4625, 'lea', 'PC-LEA', inside(w, 151))),
      ...d.users.map((u, i) => event(at(3, 5 + i * 11, 3), 4625, u.SamAccountName, 'PORTAIL', foe)), event(at(4, 31, 40), 4624, VICTIM, 'PORTAIL', foe),
    ]
  }),
  steps: [
    find({
      say: 'Aucun compte verrouillé cette nuit, aucune alerte. Pourtant, il y a des échecs. Regroupons-les.',
      goal: 'Quelle adresse échoue le plus ? Après l’événement 4625, ajoute `| Group-Object IpAddress`.',
      hints: [DESK, 'Group-Object compte les lignes qui ont la même valeur.', 'Tape `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4625} | Group-Object IpAddress`.'],
      solve: () => [GO, `${seen(4625)} | Group-Object IpAddress`],
      value: (w) => foes(w)[0],
      wrong: 'Celle qui a le plus grand Count.',
    }),
    find({
      say: 'Une seule machine, sept échecs. Mais aucun compte n’est bloqué : elle change de compte à chaque fois.',
      goal: 'Combien de comptes ont été essayés ? Regroupe par `Account`.',
      hints: ['La même commande, une autre colonne.', 'Une ligne par compte : compte les lignes.', 'Remplace IpAddress par Account : sept lignes, tous les comptes.'],
      solve: () => [`${seen(4625)} | Group-Object Account`],
      value: (w) => String(ad(w).users.length),
      wrong: 'Une ligne par compte. Compte-les.',
    }),
    pick({
      say: 'Un essai par compte, toutes les onze minutes. Les deux autres échecs de Léa viennent de son propre PC.',
      goal: 'Que fait-elle ?',
      among: [['Une force brute sur un seul compte', 'Là, un seul compte aurait des milliers d’échecs, et serait bloqué.'], ['Un mot de passe courant, essayé partout', null], ['Des employés se trompent', 'Tous, la nuit, depuis la même adresse ?']],
      hints: ['Elle ne cherche pas un compte précis.', 'Bienvenue2026! marche peut-être pour quelqu’un.', 'Un mot de passe courant, essayé partout : un arrosage.'],
    }),
    find({
      say: 'Le [password spraying], ou arrosage. Il suffit qu’une personne ait choisi ce mot de passe.',
      goal: 'Quel compte s’est ouvert depuis cette adresse ? Cherche dans les entrées, 4624.',
      hints: ['Affiche les colonnes utiles : Format-Table TimeCreated, Account, IpAddress.', 'Une seule entrée vient d’Internet, les autres du bureau.', 'Tape `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=4624} | Format-Table TimeCreated, Account, IpAddress`.'],
      solve: () => [`${seen(4624)} | Format-Table TimeCreated, Account, IpAddress`],
      value: () => VICTIM,
      wrong: 'La ligne avec l’adresse de l’attaquant, au milieu de la nuit.',
    }),
    act({
      say: 'Il a donc le mot de passe de Nina. Il faut qu’il ne serve plus.',
      goal: 'Remplace-le : `Set-ADAccountPassword nina -Reset`.',
      hints: ['Comme pour Sami : deux fois le nouveau.', 'Douze caractères, avec majuscule, chiffre et signe.', 'Tape `Set-ADAccountPassword nina -Reset`, puis deux fois un mot de passe solide.'],
      solve: () => [`Set-ADAccountPassword ${VICTIM} -Reset`, 'Bitte-Amarrage-51', 'Bitte-Amarrage-51'],
      done: (_, w) => (who(w, VICTIM)!.PasswordLastSet.startsWith('03/11/2025') ? (who(w, VICTIM)!.Enabled ? '' : 'Bon réflexe, il est coupé. Mais l’ancien mot de passe marcherait encore demain : change-le.') : null),
    }),
    act({
      say: 'Et on ferme la porte à cette machine, dans le pare-feu de Windows.',
      goal: 'Bloque son adresse avec `New-NetFirewallRule`.',
      hints: ['Regarde l’exemple : `Get-Help New-NetFirewallRule`.', 'Il faut un nom, -Direction Inbound, -RemoteAddress et son adresse, -Action Block.', 'Tape New-NetFirewallRule -DisplayName Arrosage -Direction Inbound -Action Block -RemoteAddress, puis son adresse.'],
      solve: (w) => [`New-NetFirewallRule -DisplayName Arrosage -Direction Inbound -Action Block -RemoteAddress ${foes(w)[0]}`],
      done: (_, w) => {
        const rule = ad(w).firewall.at(-1)
        if (!rule) return ''
        if (ad(w).firewall.some((r) => r.Action === 'Block' && r.RemoteAddress === 'Any')) return 'Sans -RemoteAddress, tu bloques tout le monde ! Supprime-la : Remove-NetFirewallRule, et son nom.'
        if (ad(w).firewall.some((r) => r.Action === 'Block' && r.Direction === 'Inbound' && r.RemoteAddress === foes(w)[0])) return null
        return rule.Action === 'Allow' ? 'Cette règle la laisse entrer. Il faut -Action Block.' : rule.Direction === 'Outbound' ? 'Outbound : ce qui sort. On veut Inbound.' : 'Ce n’est pas l’adresse de l’attaquant.'
      },
    }),
  ],
  recap: [
    { term: 'Arrosage', text: 'un mot de passe, tous les comptes' },
    { term: 'Group-Object', text: 'le détail ne dit rien, le total parle' },
    { term: 'Second facteur', text: 'avec lui, le bon mot de passe ne suffit plus' },
  ],
  practice: 'Get-NetFirewallRule -Direction Inbound -Action Block',
  lab,
  demos: [lesson(1671, () => [
    { say: 'Je cherche qui se trompe, et d’où.', cmd: GO },
    { say: 'Ligne à ligne, tout se ressemble.', cmd: `${seen(4625)} | Format-Table Account, Computer`, mark: 'PC-ACCUEIL' },
    { say: 'Je regroupe par PC. Un seul concentre les échecs.', cmd: `${seen(4625)} | Group-Object Computer`, mark: '6' },
    { say: 'Sort-Object range du plus grand au plus petit.', cmd: `${seen(4625)} | Group-Object Computer | Sort-Object Count -Descending`, mark: 'PC-ACCUEIL' },
    { say: 'Un seul compte visé sur ce PC : c’est une faute répétée, pas un arrosage.', cmd: `${seen(4625)} | Group-Object Account`, mark: 'marc' },
    { say: 'Pour bloquer une adresse, une règle de pare-feu. Voici la forme.', cmd: 'New-NetFirewallRule -DisplayName "Test" -Direction Inbound -RemoteAddress 203.0.113.200 -Action Block', mark: '203.0.113.200' },
  ], (d, w) => { d.events = [...morning(w), ...[0, 1, 2, 3, 4, 5].map((i) => event(at(8, 10 + i), 4625, 'marc', 'PC-ACCUEIL', inside(w, 156))), event(at(8, 3), 4625, 'timo', 'PC-TIMO', inside(w, 153))] })],
}

const OLD = 'PC-GRUE'
export const dossiersPartages: Mission = {
  id: 'dossiers-partages',
  title: 'Les dossiers partagés',
  xp: 160,
  build: (seed) => office(seed),
  setup: onDomain((d) => {
    d.shares.find((s) => s.Name === 'Compta')!.access = [{ AccountName: EVERYONE, AccessRight: 'Full' }]
    d.smb1 = true
    d.computers.splice(3, 0, { Name: OLD, OperatingSystem: 'Windows 7 Professionnel', Enabled: true, LastLogonDate: '09/01/2026 16:12:00' })
  }),
  steps: [
    find({
      say: 'Le serveur partage des dossiers avec tous les PC. Reste à savoir qui ouvre quoi.',
      goal: 'Quel dossier sensible est ouvert à « Tout le monde » ? `Get-SmbShare | Get-SmbShareAccess`',
      hints: [DESK, 'Commun est fait pour tous. Un autre ne devrait pas l’être.', 'Tape `Get-SmbShare | Get-SmbShareAccess` : les salaires sont dans Compta.'],
      solve: () => [GO, 'Get-SmbShare | Get-SmbShareAccess'],
      value: () => 'Compta',
      wrong: (v) => (v === 'commun' ? 'Celui-là est fait pour tous, en lecture. Cherche un dossier privé.' : 'Deux lignes disent « Tout le monde ». Laquelle est anormale ?'),
    }),
    act({
      say: 'Les salaires, lisibles par tous. Et Full permet même de les effacer.',
      goal: 'Retire cet accès : `Revoke-SmbShareAccess Compta -AccountName "Tout le monde"`.',
      hints: ['Revoke : reprendre un droit.', 'Le partage, puis qui perd l’accès.', 'Tape `Revoke-SmbShareAccess Compta -AccountName "Tout le monde"`, puis O.'],
      solve: () => [`Revoke-SmbShareAccess Compta -AccountName "${EVERYONE}"`, 'O'],
      done: (_, w) => (!ad(w).shares.find((s) => s.Name === 'Commun')!.access.length ? 'Commun doit rester ouvert à tous. Rends-lui son accès en lecture : Grant-SmbShareAccess.' : ad(w).shares.find((s) => s.Name === 'Compta')!.access.some((a) => a.AccountName === EVERYONE) ? '' : null),
    }),
    act({
      say: 'Plus personne n’entre, même pas Léa. Rends l’accès à son groupe, avec le droit juste.',
      goal: '`Grant-SmbShareAccess Compta -AccountName Compta -AccessRight Change`',
      hints: ['Read : lire. Change : lire et modifier. Full : tout, droits compris.', 'Le premier Compta est le dossier, le second est le groupe.', 'Recopie la commande de la consigne, puis O.'],
      solve: () => ['Grant-SmbShareAccess Compta -AccountName Compta -AccessRight Change', 'O'],
      done: (_, w) => {
        const access = ad(w).shares.find((s) => s.Name === 'Compta')!.access
        const mine = access.find((a) => a.AccountName === 'Compta')
        const extra = access.find((a) => a.AccountName !== 'Compta')
        return extra ? `« ${extra.AccountName} » n’a rien à faire là. Donne le droit au groupe Compta, et à lui seul.` : !mine ? '' : mine.AccessRight === 'Change' ? null : mine.AccessRight === 'Full' ? 'Full laisse aussi changer les droits. Change suffit.' : 'Avec Read, Léa lit la paie mais ne peut pas la corriger. Mets Change.'
      },
    }),
    find({
      say: 'Ces partages parlent [SMB]. La version 1, très ancienne, a laissé passer le [rançongiciel] WannaCry en 2017.',
      goal: 'Est-elle allumée ici ? `Get-SmbServerConfiguration`',
      hints: ['Lis EnableSMB1Protocol.', 'True : oui. False : non.', 'Tape `Get-SmbServerConfiguration` : elle vaut True.'],
      solve: () => ['Get-SmbServerConfiguration'],
      value: () => ['True', 'oui', 'allumee', 'activee'],
      wrong: 'EnableSMB1Protocol, pas EnableSMB2Protocol.',
    }),
    act({
      say: 'Personne ne devrait plus en avoir besoin.',
      goal: 'Éteins-la : `Set-SmbServerConfiguration -EnableSMB1Protocol $false`.',
      hints: ['Set change le réglage que Get vient de lire.', '$false : non.', 'Tape `Set-SmbServerConfiguration -EnableSMB1Protocol $false`, puis O.'],
      solve: () => ['Set-SmbServerConfiguration -EnableSMB1Protocol $false', 'O'],
      done: (_, w) => (ad(w).smb1 ? '' : null),
    }),
    find({
      say: 'Une minute plus tard, un appel : un vieux PC n’ouvre plus les partages. Il ne connaît que SMBv1.',
      goal: 'Lequel ? `Get-ADComputer -Filter * -Properties OperatingSystem`',
      hints: ['Compare les systèmes : l’un est bien plus vieux.', 'Windows 7 ne reçoit plus de corrections depuis 2020.', 'Tape `Get-ADComputer -Filter * -Properties OperatingSystem` : c’est le PC de la grue.'],
      solve: () => ['Get-ADComputer -Filter * -Properties OperatingSystem'],
      value: () => [OLD, 'grue'],
      wrong: 'Celui qui n’a pas Windows 11.',
    }),
    pick({
      say: 'Ce PC pilote la grue. Le remplacer prendra trois mois.',
      goal: 'Que fais-tu en attendant ?',
      among: [['Rallumer SMBv1 pour tout le monde', 'Un seul vieux PC mettrait toute l’entreprise en danger.'], ['L’isoler dans son propre VLAN', null], ['Ne rien faire', 'La grue s’arrête, ou le PC reste ouvert à tous. Ni l’un ni l’autre.']],
      hints: ['On ne peut pas le corriger. On peut l’entourer.', 'Pense au chapitre Les cloisons.', 'Un VLAN rien que pour lui, avec le strict nécessaire.'],
    }),
  ],
  recap: [
    { term: 'Tout le monde', text: 'le mot à chercher dans les partages' },
    { term: 'Read, Change, Full', text: 'le plus petit qui suffit' },
    { term: 'Vieux système', text: 'on l’isole en attendant mieux' },
  ],
  practice: 'Get-SmbShare',
  lab,
  demos: [lesson(1681, () => [
    { say: 'Quels dossiers ce serveur partage-t-il ?', cmd: GO },
    { say: 'Trois partages, avec leur vrai chemin sur le disque.', cmd: 'Get-SmbShare', mark: 'C:\\Partages\\Quai' },
    { say: 'Qui entre dans Quai ? Le groupe, et Marc en direct.', cmd: 'Get-SmbShareAccess Quai', mark: 'marc' },
    { say: 'Marc n’en a plus besoin. Je reprends son accès.', cmd: 'Revoke-SmbShareAccess Quai -AccountName marc', mark: 'Confirmer' },
    { say: 'Oui.', cmd: 'O' },
    { say: 'Le groupe Direction, lui, pourra lire, sans rien modifier.', cmd: 'Grant-SmbShareAccess Quai -AccountName Direction -AccessRight Read -Force' },
    { say: 'Un groupe, un droit, une ligne : facile à relire dans un an.', cmd: 'Get-SmbShareAccess Quai', mark: 'Direction' },
  ], (d) => { d.shares.find((s) => s.Name === 'Quai')!.access.push({ AccountName: 'marc', AccessRight: 'Full' }) })],
}

const NEST = 'C:\\ProgramData\\Maj'
const TASK = 'MajSysteme'
/** Un programme caché dans un dossier que l'antivirus a l'ordre d'ignorer, et une tâche qui le relance. */
function nest(d: Domain, m: Machine) {
  Object.assign(d.defender, { realtime: false, exclusions: [NEST], threats: [], hidden: [{ ThreatName: 'Trojan:Win32/Agent', Resources: `${NEST}\\maj.exe` }] })
  d.tasks.push({ TaskName: TASK, State: 'Ready', Author: GHOST, Execute: `${NEST}\\maj.exe`, Trigger: 'Toutes les 10 minutes' })
  m.root.entries.ProgramData = dir({ Maj: dir({ 'maj.exe': file('(programme)\n', m.user) }, m.user) }, m.user)
}
export const antivirusEndormi: Mission = {
  id: 'antivirus-endormi',
  title: 'L’antivirus endormi',
  xp: 170,
  build: (seed) => office(seed),
  setup: onDomain((d, _, m) => nest(d, m)),
  steps: [
    find({
      say: 'Windows a son antivirus, Defender. La première chose que fait un intrus : l’endormir.',
      goal: 'Surveille-t-il encore en temps réel ? `Get-MpComputerStatus`',
      hints: [DESK, 'Lis RealTimeProtectionEnabled.', 'Tape `Get-MpComputerStatus` : la réponse est False.'],
      solve: () => [GO, 'Get-MpComputerStatus'],
      value: () => ['False', 'non'],
      wrong: 'AntivirusEnabled dit qu’il est installé. RealTimeProtectionEnabled dit s’il regarde.',
    }),
    act({
      say: 'Installé, mais les yeux fermés.',
      goal: 'Réveille-le : `Set-MpPreference -DisableRealtimeMonitoring $false`.',
      hints: ['Attention à la double négation.', 'Ne pas désactiver la surveillance : Disable… $false.', 'Tape `Set-MpPreference -DisableRealtimeMonitoring $false`.'],
      solve: () => ['Set-MpPreference -DisableRealtimeMonitoring $false'],
      done: (a, w) => (ad(w).defender.realtime ? null : /disablerealtime/i.test(a.cmd) && !shown(a, 'Exemple') ? 'Là, tu viens de confirmer qu’il dort. On veut $false.' : ''),
    }),
    find({
      say: 'Il est réveillé, et ne trouve rien. Quelqu’un lui a peut-être dit où ne pas regarder.',
      goal: 'Quel dossier ignore-t-il ? `Get-MpPreference`',
      hints: ['Une exclusion est un endroit que l’antivirus saute.', 'Lis ExclusionPath.', 'Tape `Get-MpPreference` : le dossier est entre accolades.'],
      solve: () => ['Get-MpPreference'],
      value: () => [NEST, 'ProgramData\\Maj', 'maj'],
      wrong: 'Le chemin entre accolades, après ExclusionPath.',
    }),
    act({
      say: 'Un dossier caché, avec un faux nom de mise à jour.',
      goal: 'Retire l’exclusion avec `Remove-MpPreference -ExclusionPath C:\\ProgramData\\Maj`, puis lance `Start-MpScan`.',
      hints: ['D’abord retirer, ensuite analyser.', 'Sans la première commande, l’analyse saute encore ce dossier.', 'Tape `Remove-MpPreference -ExclusionPath C:\\ProgramData\\Maj`, puis `Start-MpScan`.'],
      solve: () => [`Remove-MpPreference -ExclusionPath ${NEST}`, 'Start-MpScan'],
      done: (a, w) => { const v = ad(w).defender; return v.threats.length || !v.hidden.length ? null : /mpscan/i.test(a.cmd) ? 'Rien trouvé : il saute toujours ce dossier. Retire d’abord l’exclusion.' : '' },
    }),
    find({
      say: 'Un cheval de Troie. Avant de l’effacer : qu’est-ce qui le lance ? Sous Windows, le cron s’appelle tâche planifiée.',
      goal: 'Quelle tâche lance ce programme ? `Get-ScheduledTask | Format-List`',
      hints: ['Execute : le programme lancé.', 'Cherche le dossier ProgramData, puis remonte à TaskName.', 'Tape `Get-ScheduledTask | Format-List` : la dernière de la liste.'],
      solve: () => ['Get-ScheduledTask | Format-List'],
      value: () => TASK,
      wrong: (v) => (/edge|sauvegarde/.test(v) ? 'Celle-là lance un programme connu. Regarde Execute.' : 'La tâche dont Execute contient ProgramData.'),
    }),
    act({
      say: 'La tâche d’abord, le fichier ensuite. Dans l’autre sens, il pourrait revenir.',
      goal: 'Supprime-la avec `Unregister-ScheduledTask`, puis efface la menace avec `Remove-MpThreat`.',
      hints: ['Le nom de la tâche va juste après la commande.', '`Unregister-ScheduledTask MajSysteme`, puis O.', 'Ensuite, tape Remove-MpThreat, seul.'],
      solve: () => [`Unregister-ScheduledTask ${TASK}`, 'O', 'Remove-MpThreat'],
      done: (_, w) => {
        const d = ad(w)
        if (!d.tasks.some((t) => t.TaskName === 'Sauvegarde-nuit')) return 'Tu as supprimé la sauvegarde de nuit ! Recommence le niveau : elle est indispensable.'
        const task = d.tasks.some((t) => t.TaskName === TASK)
        return !task && !d.defender.hidden.length ? null : task && !d.defender.hidden.length ? 'Le fichier est parti, mais la tâche tourne encore toutes les 10 minutes.' : ''
      },
    }),
  ],
  recap: [
    { term: 'Temps réel', text: 'vérifie qu’il est vraiment allumé' },
    { term: 'Exclusion', text: 'la cachette préférée' },
    { term: 'Tâche planifiée', text: 'ce qui relance le programme' },
  ],
  practice: 'Get-MpComputerStatus ; Get-MpPreference',
  lab,
  demos: [lesson(1691, () => [
    { say: 'Voici un serveur sain, pour connaître le normal.', cmd: GO },
    { say: 'Installé, éveillé, à jour de ce matin.', cmd: 'Get-MpComputerStatus', mark: 'RealTimeProtectionEnabled' },
    { say: 'Aucune exclusion : les accolades sont vides.', cmd: 'Get-MpPreference', mark: '{}' },
    { say: 'Les tâches planifiées, avec leur auteur.', cmd: 'Get-ScheduledTask', mark: 'Sauvegarde-nuit' },
    { say: 'En liste, on voit surtout le programme lancé. Ici, dans System32 et Program Files.', cmd: 'Get-ScheduledTask | Format-List', mark: 'C:\\Windows\\System32\\wbadmin.exe' },
    { say: 'Une analyse. Rien à signaler.', cmd: 'Start-MpScan', mark: 'Analyse terminée' },
  ])],
}

const CENTRAL = '/var/log/central'
const spy = (w: World) => foes(w)[2]
type Note = [t: number, source: string, text: string]
const collect = (m: Machine, notes: Note[]) => {
  for (const source of new Set(notes.map(([, s]) => s))) put(m, `${CENTRAL}/${source}.log`, notes.filter(([, s]) => s === source).toSorted(([a], [b]) => a - b).map(([t, , text]) => `${clock(t)} ${source} ${text}\n`).join(''))
}
const onCentral = (notes: (w: World) => Note[]): Setup => (m, w) => { ready(m, w); if (m.device === 'serveur') collect(m, notes(w)) }
const normal = (w: World): Note[] => [
  [at(1, 0), 'annuaire', `TACHE compte=admin ip=${inside(w, 16)} sauvegarde terminee`], [at(7, 45), 'portail', `ENTREE compte=nina ip=${foes(w)[1]}`], [at(7, 52), 'annuaire', `ENTREE compte=lea ip=${inside(w, 151)}`], [at(8, 1), 'fichiers', `LECTURE compte=lea ip=${inside(w, 151)} paie.xlsx`],
  [at(8, 4), 'pare-feu', `BLOQUE ip=${foes(w)[0]} port=23`], [at(8, 9), 'annuaire', `ECHEC compte=timo ip=${inside(w, 153)}`],
]
export const siem: Mission = {
  id: 'siem',
  title: 'Tout au même endroit',
  xp: 170,
  server: true,
  build: (seed) => office(seed),
  setup: onCentral((w) => [
    ...normal(w),
    [at(2, 3, 11), 'pare-feu', `BLOQUE ip=${spy(w)} port=3389`], [at(2, 3, 40), 'pare-feu', `BLOQUE ip=${spy(w)} port=445`], [at(2, 9, 2), 'portail', `ENTREE compte=oda ip=${spy(w)}`],
    [at(2, 14, 30), 'annuaire', `ECHEC compte=admin ip=${spy(w)}`], [at(2, 14, 52), 'annuaire', `ECHEC compte=ines ip=${spy(w)}`], [at(2, 27, 18), 'fichiers', `COPIE compte=oda ip=${spy(w)} clients.xlsx`],
  ]),
  steps: [
    pick({
      say: 'Quatre machines, quatre journaux. Et un intrus malin efface celui de la machine qu’il attaque.',
      goal: 'Pourquoi en envoyer une copie ailleurs, à chaque ligne ?',
      among: [['Pour gagner de la place', 'Au contraire, ça en prend le double.'], ['Pour qu’il ne puisse pas tout effacer', null], ['Pour aller plus vite', 'Un peu, pour chercher. Mais pense à l’intrus.']],
      hints: ['L’intrus est sur une machine, pas sur toutes.', 'La copie est déjà partie quand il efface.', 'Il ne peut plus effacer ses traces.'],
    }),
    find({
      seat: 'serveur',
      say: 'Un [SIEM] réunit tous les journaux. Ici, une version simple : le dossier `/var/log/central`.',
      goal: 'Sur le serveur, cherche ECHEC dans annuaire.log. Quelle adresse vient d’Internet ?',
      hints: ['Le bureau commence par 192.168.', 'grep, le mot, puis `/var/log/central/annuaire.log`.', 'Tape `grep ECHEC /var/log/central/annuaire.log` : une adresse ne commence pas par 192.168.'],
      solve: () => [`grep ECHEC ${CENTRAL}/annuaire.log`],
      value: (w) => spy(w),
      wrong: 'Celle qui ne commence pas par 192.168.',
    }),
    find({
      seat: 'serveur',
      say: 'Deux échecs, ce n’est rien. Mais cette adresse a-t-elle été vue ailleurs ?',
      goal: 'Cherche-la dans tout le dossier : `grep -r`. Combien de journaux en parlent ?',
      hints: ['grep -r, l’adresse, puis `/var/log/central`.', 'Le nom du journal est au début de chaque ligne.', 'Pare-feu, portail, annuaire, fichiers : les quatre.'],
      solve: (w) => [`grep -r ${spy(w)} ${CENTRAL}`],
      value: () => ['4', 'quatre'],
      wrong: 'Compte les journaux différents, pas les lignes.',
    }),
    find({
      seat: 'serveur',
      say: 'Mises bout à bout, ces lignes racontent la nuit. Remets-les dans l’ordre des heures.',
      goal: 'Avec quel compte est-il entré ?',
      hints: ['Cherche ENTREE, avec son adresse.', 'Le portail l’a laissé passer à 2 h 09.', 'Sur la ligne ENTREE : compte=oda.'],
      solve: (w) => [`grep -r ${spy(w)} ${CENTRAL}`],
      value: () => 'oda',
      wrong: 'admin et ines ont échoué. Quel compte a ENTREE ?',
    }),
    find({
      seat: 'serveur',
      say: 'Bloqué, puis entré, puis curieux. Et à la fin, il s’est servi.',
      goal: 'Quel fichier a-t-il copié ?',
      hints: ['La dernière ligne, dans le temps.', 'Le journal du serveur de fichiers : COPIE.', 'À 2 h 27 : clients.xlsx.'],
      solve: (w) => [`grep -r ${spy(w)} ${CENTRAL}`],
      value: () => ['clients.xlsx', 'clients'],
      wrong: 'La ligne COPIE, tout au bout.',
    }),
    pick({
      say: 'Inès coupe le compte d’Oda. Mais aucune de ces lignes, seule, n’aurait réveillé quelqu’un.',
      goal: 'Quelle alerte régler dans le SIEM ?',
      among: [['Chaque échec de mot de passe', 'Cinquante alertes par jour : plus personne ne les lira.'], ['Chaque entrée sur le portail', 'Toute l’équipe entre par là chaque matin.'], ['Une adresse bloquée, puis entrée', null]],
      hints: ['Une bonne alerte est rare, et presque toujours vraie.', 'Relie deux sources : le pare-feu et le portail.', 'Bloquée d’abord, entrée ensuite : presque jamais normal.'],
    }),
  ],
  recap: [
    { term: 'SIEM', text: 'tous les journaux, une seule recherche' },
    { term: 'Corréler', text: 'des lignes banales, ensemble, font une histoire' },
    { term: 'Alerte utile', text: 'rare, et presque toujours vraie' },
  ],
  practice: 'grep -r "Failed password" /var/log 2>/dev/null',
  demos: [demo(1701, (w) => [
    { say: 'Chaque machine envoie ici une copie de son journal.', cmd: `ls ${CENTRAL}`, mark: 'pare-feu.log' },
    { say: 'Une ligne : l’heure, la machine, l’action, puis qui et d’où.', cmd: `cat ${CENTRAL}/annuaire.log`, mark: 'ECHEC' },
    { say: 'Je suis Léa : son adresse, dans tous les journaux d’un coup.', cmd: `grep -r ${inside(w, 151)} ${CENTRAL}`, mark: 'fichiers.log' },
    { say: 'Une adresse, deux lignes, une histoire : elle ouvre sa session, puis la paie. Normal.', table: [['Heure', 'Journal', 'Action'], ['07:52', 'annuaire', 'entrée'], ['08:01', 'fichiers', 'lecture de la paie']] },
  ], { seat: 'serveur', setup: onCentral(normal) })],
}

/** Ce que l'intrus trouve encore ouvert. null : il est vraiment dehors. */
function haunted(w: World): string | null {
  const d = ad(w)
  const phantom = who(w, GHOST)
  if (d.tasks.some((t) => t.TaskName === TASK && t.State !== 'Disabled')) return 'Ta tâche planifiée me relance toutes les 10 minutes. Me revoilà.'
  if (phantom?.Enabled) return 'Le compte support-it marche toujours. Merci de l’avoir gardé.'
  if (members(w, ADMINS).includes(GHOST)) return 'support-it est éteint, mais encore administrateur. Un clic, et je règne.'
  if (who(w, 'ines')!.PasswordLastSet.startsWith('03/11/2025')) return 'Je connais encore le mot de passe d’Inès : c’est elle qui m’a créé, tu te souviens ?'
  if (keepers(w)) return `L’intrus est dehors, mais ${keepers(w) === 'admin' ? 'toi' : 'Inès'} aussi : il manque ${keepers(w)} dans Admins du domaine.`
  if (d.defender.exclusions.length) return 'Ton antivirus saute toujours mon dossier. J’y suis très bien.'
  if (!d.defender.realtime) return 'Ton antivirus dort encore. Je peux tout redéposer.'
  if (d.defender.hidden.length) return 'Mon programme est encore sur le disque. Il suffit de le lancer.'
  if (d.shares.find((s) => s.Name === 'Compta')!.access.some((a) => a.AccountName === EVERYONE)) return 'Le dossier Compta est ouvert à Tout le monde. Je n’ai même plus besoin de compte.'
  if (!d.shares.find((s) => s.Name === 'Compta')!.access.some((a) => a.AccountName === 'Compta')) return 'L’intrus est dehors, mais la compta aussi : son groupe n’a plus accès à son dossier.'
  if (!d.tasks.some((t) => t.TaskName === 'Sauvegarde-nuit')) return 'L’intrus est dehors, mais tu as supprimé la sauvegarde de nuit.'
  if (!who(w, 'ines')!.Enabled) return 'Le compte d’Inès est coupé : elle ne peut plus t’aider. Réactive-le.'
  return null
}
const WIPED = at(3, 12, 26)
export const compteFantome: Mission = {
  id: 'compte-fantome',
  title: 'Le compte fantôme',
  boss: true,
  xp: 300,
  server: true,
  build: (seed) => office(seed),
  setup: onDomain((d, w, m) => {
    ghost(d)
    nest(d, m)
    groupOf(d, ADMINS)!.members.push(GHOST)
    d.shares.find((s) => s.Name === 'Compta')!.access.push({ AccountName: EVERYONE, AccessRight: 'Full' })
    const pc = inside(w, 156)
    d.events = [event(WIPED, 1102, GHOST, 'ANNUAIRE', inside(w, 16)), event(WIPED + 21, 4624, GHOST, 'PC-ACCUEIL', pc), ...morning(w)]
  }),
  steps: [
    {
      say: 'Défi. Un compte inconnu est administrateur du domaine : `support-it`. Personne ne l’a demandé.',
      goal: 'Reprends l’annuaire, point par point, puis passe la main. Chaque oubli coûte 5 XP.',
      table: () => [['Où regarder', 'Commande'], ['Comptes, groupes', 'Get-ADGroupMember'], ['Tâches', 'Get-ScheduledTask'], ['Antivirus', 'Get-MpPreference'], ['Partages', 'Get-SmbShareAccess'], ['Mot de passe volé', 'celui d’Inès']],
      hints: [
        'Suis la fiche de haut en bas. Le mot de passe d’Inès est volé, lui aussi.',
        'Compte désactivé et hors du groupe, tâche supprimée, antivirus réveillé et sans exclusion, partage refermé.',
        'Tu as déjà tapé chaque commande dans ce chapitre. Termine par Start-MpScan, puis Remove-MpThreat.',
      ],
      expects: 'disk',
      action: 'Passer la main',
      miss: 5,
      check: (a, w) => (a.kind === 'disk' ? haunted(w) : null),
      solution: (w) => ({ kind: 'disk', server: server(w) }),
      solve: () => [
        GO, `Disable-ADAccount ${GHOST}`, `Remove-ADGroupMember "${ADMINS}" ${GHOST}`, 'O', 'Set-ADAccountPassword ines -Reset', 'Balise-Nord-2207', 'Balise-Nord-2207', `Unregister-ScheduledTask ${TASK}`, 'O',
        'Set-MpPreference -DisableRealtimeMonitoring $false', `Remove-MpPreference -ExclusionPath ${NEST}`, 'Start-MpScan', 'Remove-MpThreat', `Revoke-SmbShareAccess Compta -AccountName "${EVERYONE}"`, 'O',
      ],
    },
    find({
      say: 'L’annuaire est à toi. Mais le journal de la nuit est presque vide : 1102, il a été effacé.',
      goal: 'À quelle heure ?',
      hints: ['L’effacement laisse lui-même une trace.', 'Le journal Security, numéro 1102.', 'Tape `Get-WinEvent -FilterHashtable @{LogName=\'Security\'; Id=1102}` et lis l’heure.'],
      solve: () => [seen(1102)],
      value: () => hourOf(clock(WIPED)),
      wrong: 'L’heure est dans la colonne TimeCreated.',
    }),
    pick({
      say: 'Le reste de la nuit manque. Où retrouver ce qu’il a fait ?',
      goal: 'Où cherches-tu ?',
      among: [['Dans les copies du SIEM', null], ['Nulle part, c’est perdu', 'Sur cette machine, oui. Mais elle n’était pas la seule à écrire.'], ['Dans la corbeille de Windows', 'Un journal effacé n’y passe pas.']],
      hints: ['Qui d’autre a reçu ces lignes ?', 'Chaque ligne est partie ailleurs, avant d’être effacée.', 'Le SIEM en garde une copie.'],
    }),
  ],
  recap: [
    { term: 'Compte fantôme', text: 'désactivé, sans droits, gardé comme preuve' },
    { term: 'Tout ce qu’il a touché', text: 'tâche, antivirus, partage, mot de passe' },
    { term: '1102', text: 'effacer le journal, c’est encore une trace' },
  ],
  practice: 'Get-ADGroupMember "Domain Admins"',
  lab: lab2,
  demos: [lesson(1711, () => [
    { say: 'La ronde d’un annuaire sain. D’abord, qui a tous les droits ?', cmd: GO },
    { say: 'Deux noms, connus.', cmd: `Get-ADGroupMember "${ADMINS}"`, mark: 'Inès' },
    { say: 'Les comptes par date de naissance. Aucun n’est récent.', cmd: 'Get-ADUser -Filter * | Sort-Object Created -Descending | Format-Table Name, Created, Enabled', mark: 'Created' },
    { say: 'Les tâches : des auteurs connus.', cmd: 'Get-ScheduledTask', mark: 'Author' },
    { say: 'L’antivirus : éveillé.', cmd: 'Get-MpComputerStatus', mark: 'True' },
    { say: 'Sans exclusion.', cmd: 'Get-MpPreference', mark: '{}' },
    { say: 'Les partages : un seul est ouvert à tous, et c’est normal.', cmd: 'Get-SmbShare | Get-SmbShareAccess', mark: 'Commun' },
    { say: 'Chez toi, tout ce qui diffère de cette ronde est à corriger.', table: [['Point', 'Normal'], ['Admins', 'admin, ines'], ['Tâches', 'Sauvegarde-nuit, MicrosoftEdgeUpdate'], ['Antivirus', 'éveillé, sans exclusion'], ['Partages', 'Commun seul ouvert à tous']] },
  ])],
}

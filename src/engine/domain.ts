import type { FileNode, Machine } from './machine'
import { deviceById, type Network } from './network'
import { dir, file } from './shell/files'

/** Ce que PowerShell manipule : des lignes à colonnes nommées, jamais du texte. */
export type Value = string | number | boolean | string[]
export type Obj = Record<string, Value>
export type Person = {
  SamAccountName: string; Name: string; Title: string; Department: string; Enabled: boolean; LockedOut: boolean
  PasswordNeverExpires: boolean; ChangePasswordAtLogon: boolean; PasswordLastSet: string; LastLogonDate: string; Created: string
}
export type Group = { Name: string; Description: string; members: string[] }
export type Access = { AccountName: string; AccessRight: string }
export type Share = { Name: string; Path: string; Description: string; access: Access[] }
export type Threat = { ThreatName: string; Resources: string }
/** Un serveur Windows qui tient l'annuaire de l'entreprise : comptes, groupes, règles, journal. */
export type Domain = {
  users: Person[]
  groups: Group[]
  computers: Obj[]
  policy: { MinPasswordLength: number; LockoutThreshold: number; ComplexityEnabled: boolean; MaxPasswordAge: string }
  gpos: Obj[]
  events: Obj[]
  services: Obj[]
  shares: Share[]
  smb1: boolean
  /** `hidden` : ce que l'antivirus trouverait s'il pouvait regarder. */
  defender: { realtime: boolean; exclusions: string[]; threats: Threat[]; hidden: Threat[] }
  tasks: Obj[]
  firewall: Obj[]
}

export const ADMINS = 'Admins du domaine'
export const EVERYONE = 'Tout le monde'

export const person = (SamAccountName: string, Name: string, Title: string, Department: string, more: Partial<Person> = {}): Person => ({
  SamAccountName, Name, Title, Department, Enabled: true, LockedOut: false, PasswordNeverExpires: false, ChangePasswordAtLogon: false,
  PasswordLastSet: '03/11/2025 09:12:00', LastLogonDate: '12/01/2026 07:52:00', Created: '04/09/2023 10:00:00', ...more,
})

const NOTE = `Serveur ANNUAIRE
Domaine : quai9.lan
Il connaît chaque compte, chaque PC et chaque groupe.
Une erreur ici touche toute l'entreprise.
`

export function annuaire(net: Network, device: string): Machine {
  const user = 'admin'
  const home = `/Users/${user}`
  const root = dir({
    Partages: dir({ Compta: dir({}, user), Quai: dir({}, user), Commun: dir({}, user) }, user),
    Users: dir({ [user]: dir({ Desktop: dir({}, user), Documents: dir({}, user), 'lisez-moi.txt': file(NOTE, user) }, user), Public: dir({}, user) }, user),
    Windows: dir({}, user),
  } satisfies Record<string, FileNode>, user)
  const service = (Name: string, DisplayName: string, Status = 'Running'): Obj => ({ Status, Name, DisplayName })
  const pc = (Name: string, OperatingSystem = 'Windows 11 Pro'): Obj => ({ Name, OperatingSystem, Enabled: true, LastLogonDate: '12/01/2026 07:50:00' })
  const win: Domain = {
    users: [
      person('admin', 'Administrateur', 'Ton compte d’administration', 'Informatique'),
      person('ines', 'Inès', 'Formatrice sécurité', 'Informatique'),
      person('lea', 'Léa', 'Comptable', 'Compta'),
      person('marc', 'Marc', 'Directeur', 'Direction'),
      person('nina', 'Nina', 'Livraisons', 'Quai'),
      person('oda', 'Oda', 'Cheffe de quai', 'Quai'),
      person('timo', 'Timo', 'Grutier', 'Quai'),
    ],
    groups: [
      { Name: ADMINS, Description: 'Tous les droits, sur tous les PC', members: ['admin', 'ines'] },
      { Name: 'Compta', Description: 'Dossier des salaires et factures', members: ['lea', 'marc'] },
      { Name: 'Direction', Description: 'Dossiers de la direction', members: ['marc'] },
      { Name: 'Informatique', Description: 'Outils du support', members: ['admin', 'ines'] },
      { Name: 'Quai', Description: 'Planning et livraisons', members: ['nina', 'oda', 'timo'] },
    ],
    computers: ['LEA', 'NINA', 'TIMO', 'ODA', 'MARC', 'ACCUEIL'].map((n) => pc(`PC-${n}`)).concat(pc('ANNUAIRE', 'Windows Server 2022')),
    policy: { MinPasswordLength: 12, LockoutThreshold: 5, ComplexityEnabled: true, MaxPasswordAge: 'Jamais' },
    gpos: [
      { DisplayName: 'Mots de passe', GpoStatus: 'AllSettingsEnabled', Description: 'Longueur et verrouillage des comptes' },
      { DisplayName: 'Verrouillage écran', GpoStatus: 'AllSettingsEnabled', Description: 'Écran verrouillé après 5 minutes' },
      { DisplayName: 'Clés USB', GpoStatus: 'AllSettingsEnabled', Description: 'Clés USB bloquées' },
    ],
    events: [],
    services: [
      service('DNS', 'Serveur DNS'), service('EventLog', 'Journal des événements Windows'), service('LanmanServer', 'Serveur : partage de fichiers'),
      service('NTDS', 'Services de domaine Active Directory'), service('sshd', 'OpenSSH SSH Server'), service('W32Time', 'Temps Windows'), service('WinDefend', 'Antivirus Microsoft Defender'), service('wuauserv', 'Windows Update'),
    ],
    shares: [
      { Name: 'Commun', Path: 'C:\\Partages\\Commun', Description: 'Pour toute l’équipe', access: [{ AccountName: EVERYONE, AccessRight: 'Read' }] },
      { Name: 'Compta', Path: 'C:\\Partages\\Compta', Description: 'Salaires et factures', access: [{ AccountName: 'Compta', AccessRight: 'Change' }] },
      { Name: 'Quai', Path: 'C:\\Partages\\Quai', Description: 'Planning du quai', access: [{ AccountName: 'Quai', AccessRight: 'Change' }] },
    ],
    smb1: false,
    defender: { realtime: true, exclusions: [], threats: [], hidden: [] },
    tasks: [
      { TaskName: 'Sauvegarde-nuit', State: 'Ready', Author: 'admin', Execute: 'C:\\Windows\\System32\\wbadmin.exe', Trigger: 'Chaque jour à 01:00' },
      { TaskName: 'MicrosoftEdgeUpdate', State: 'Ready', Author: 'Microsoft', Execute: 'C:\\Program Files\\Microsoft\\EdgeUpdate.exe', Trigger: 'Chaque jour à 10:00' },
    ],
    firewall: [],
  }
  return { device, hostname: 'ANNUAIRE', user, home, cwd: home, root, history: [], contacted: [], services: {}, procs: [], listens: deviceById(net, device).ports ?? [], win }
}

export const personOf = (d: Domain, id: string) => d.users.find((u) => [u.SamAccountName, u.Name].some((n) => n.toLowerCase() === id.toLowerCase()))
export const groupOf = (d: Domain, id: string) => d.groups.find((g) => g.Name.toLowerCase() === id.toLowerCase())
/** « 12/01/2026 07:52:00 » en nombre, pour comparer deux dates. */
export const stamp = (date: string) => Number(date.replace(/^(\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+)$/, '$3$2$1$4$5$6'))

import type { Mission } from '../engine/mission'
import * as acces from './acces'
import { autreCote } from './autre-cote'
import * as barrieres from './barrieres'
import type { Chapter } from './chapters'
import * as cloisons from './cloisons'
import { grow, type SiteId } from './company'
import { DEMOS } from './demos'
import * as domaine from './domaine'
import * as enquete from './enquete'
import { enqueteMail } from './enquete-mail'
import { imprimante } from './imprimante'
import { intrus } from './intrus'
import { mails } from './mails'
import { porteB } from './porte-b'
import { premierJour } from './premier-jour'
import * as reseau from './reseau'
import * as support from './support'
import * as surveillance from './surveillance'

/** Dans l'ordre de la campagne. Le premier niveau d'un chapitre est toujours ouvert ; réussir un niveau ouvre le suivant. Le lieu du chapitre apporte ses appareils au réseau. */
const chapter = (title: string, role: string, site: SiteId, intro: string, missions: Mission[]): Chapter => ({
  title, role, site, intro,
  missions: missions.map((m, i) => ({
    ...m, open: m.open || !i,
    build: (seed, step) => grow(m.build(seed, step), site),
    demos: (m.demos ?? DEMOS[m.id])?.map((d) => ({ ...d, build: () => grow(d.build(), site) })),
  })),
})

export const CHAPTERS: Chapter[] = [
  chapter('Le support', 'Technicien : des clients, des tickets, des pannes.', 'bureau', 'Quai 9 est une petite entreprise du port. Tu es son nouveau technicien : on t’apporte les PC en panne, tu les répares.', [
    premierJour, reseau.terminal, support.nouveaux, support.disquePlein, support.disparu, support.fige, support.logiciel, support.cable, support.oubli, reseau.fouille, support.matinee,
  ]),
  chapter('Le réseau', 'Technicien : ce qui relie toutes les machines.', 'bureau', 'Un PC, tu sais faire. Maintenant, les pannes viennent d’entre les machines : le réseau.', [
    imprimante, reseau.sousReseau, reseau.sansAdresse, autreCote, reseau.nomPerdu, reseau.uneAdresse, mails, reseau.codesWeb, intrus, reseau.panneGenerale,
  ]),
  chapter('Les accès', 'Blue Team : qui a le droit de quoi.', 'entreprise', 'Quai 9 a grandi : trois étages, des baies de serveurs, des données à protéger. Tu passes à la sécurité.', [
    acces.droits, acces.proprietaire, acces.compteDeTrop, acces.empreintes, acces.motDePasse, acces.sshNiveau, acces.cleSsh, acces.fermerSsh, acces.ancienCollegue,
  ]),
  chapter('Les barrières', 'Blue Team : filtrer, chiffrer, sauvegarder.', 'entreprise', 'Chaque compte est à sa place. Reste à contrôler ce qui entre, ce qui sort, et ce qu’on peut perdre.', [
    barrieres.portesOuvertes, barrieres.pareFeu, barrieres.pareFeuPrecis, barrieres.espion, barrieres.chiffrer, barrieres.certificat, barrieres.sauvegarde, barrieres.miseAJour, barrieres.durcir,
  ]),
  chapter('Les cloisons', 'Blue Team : découper le réseau, garder les entrées.', 'entreprise', 'Un intrus finira par passer une barrière. À toi de faire qu’il ne trouve derrière qu’une petite pièce fermée.', [
    cloisons.premierSwitch, cloisons.vlanCompta, cloisons.boutDuCable, cloisons.prisesLibres, cloisons.trunk, cloisons.wifiVisiteurs, cloisons.tunnelNina, cloisons.portableVole, cloisons.secondFacteur, cloisons.grandCloisonnement,
  ]),
  chapter('La surveillance', 'Blue Team : voir l’attaque, réagir, nettoyer.', 'siege', 'Te voilà au siège. D’autres serveurs, que personne n’a encore durcis : ici, tu repères les attaques.', [
    surveillance.journal, surveillance.compter, surveillance.estEntre, surveillance.videur, surveillance.alertes, surveillance.vague, surveillance.tourniquet, surveillance.chauffe, surveillance.revient, surveillance.fuite, surveillance.nuitDeGarde,
  ]),
  chapter('Le domaine', 'Blue Team : tenir l’annuaire Windows de l’entreprise.', 'siege', 'Chaque compte, chaque PC, chaque dossier dépend d’un seul serveur Windows. Qui le tient tient tout Quai 9.', [
    domaine.powershell, domaine.annuaireNiveau, domaine.compteVerrouille, domaine.tropDAdmins, domaine.departArrivee, domaine.reglePourTous, domaine.journalWindows, domaine.arrosage, domaine.dossiersPartages, domaine.antivirusEndormi, domaine.siem, domaine.compteFantome,
  ]),
  chapter('L’attaque', 'Red Team : ouvrir une porte pour mieux la fermer.', 'siege', 'Pour bien défendre, vois une fois l’attaque de l’intérieur. La direction a signé l’autorisation.', [porteB]),
  chapter('L’enquête', 'Blue Team : remonter du premier mail au rapport.', 'siege', 'Une attaque commence souvent par un mail. Tu apprends à remonter le fil, preuve après preuve.', [
    enquete.fauxMail, enquete.enveloppe, enqueteMail, enquete.quiAClique, enquete.pieceJointe, enquete.photoBavarde, enquete.preuves, enquete.chronologie, enquete.dossier,
  ]),
]
export const MISSIONS: Mission[] = CHAPTERS.flatMap((c) => c.missions)
export const chapterOf = (id: string): Chapter => CHAPTERS.find((c) => c.missions.some((m) => m.id === id))!

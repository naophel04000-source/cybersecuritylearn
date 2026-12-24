import type { Mission } from '../engine/mission'
import * as acces from './acces'
import { autreCote } from './autre-cote'
import * as barrieres from './barrieres'
import type { Chapter } from './chapters'
import { grow, type SiteId } from './company'
import { DEMOS } from './demos'
import * as enquete from './enquete'
import { enqueteMail } from './enquete-mail'
import { imprimante } from './imprimante'
import { intrus } from './intrus'
import { mails } from './mails'
import { porteB } from './porte-b'
import { premierJour } from './premier-jour'
import * as reseau from './reseau'
import * as surveillance from './surveillance'

/** Dans l'ordre de la campagne. Le premier niveau d'un chapitre est toujours ouvert ; réussir un niveau ouvre le suivant. Le lieu du chapitre apporte ses appareils au réseau. */
const chapter = (title: string, role: string, site: SiteId, missions: Mission[]): Chapter => ({
  title, role, site,
  missions: missions.map((m, i) => ({
    ...m, open: m.open || !i,
    build: (seed, step) => grow(m.build(seed, step), site),
    demos: (m.demos ?? DEMOS[m.id])?.map((d) => ({ ...d, build: () => grow(d.build(), site) })),
  })),
})

export const CHAPTERS: Chapter[] = [
  chapter('Le réseau', 'Technicien : comprendre et dépanner.', 'bureau', [
    premierJour, reseau.terminal, reseau.sousReseau, imprimante, reseau.sansAdresse, autreCote, reseau.nomPerdu, reseau.uneAdresse, mails, reseau.codesWeb, reseau.fouille, intrus, reseau.panneGenerale,
  ]),
  chapter('Les accès', 'Blue Team : qui a le droit de quoi.', 'entreprise', [
    acces.droits, acces.proprietaire, acces.compteDeTrop, acces.empreintes, acces.motDePasse, acces.sshNiveau, acces.cleSsh, acces.fermerSsh, acces.ancienCollegue,
  ]),
  chapter('Les barrières', 'Blue Team : filtrer, chiffrer, sauvegarder.', 'entreprise', [
    barrieres.portesOuvertes, barrieres.pareFeu, barrieres.pareFeuPrecis, barrieres.espion, barrieres.chiffrer, barrieres.certificat, barrieres.sauvegarde, barrieres.miseAJour, barrieres.durcir,
  ]),
  chapter('La surveillance', 'Blue Team : voir l’attaque, réagir, nettoyer.', 'siege', [
    surveillance.journal, surveillance.compter, surveillance.estEntre, surveillance.videur, surveillance.alertes, surveillance.vague, surveillance.tourniquet, surveillance.chauffe, surveillance.revient, surveillance.fuite, surveillance.nuitDeGarde,
  ]),
  chapter('L’attaque', 'Red Team : ouvrir une porte pour mieux la fermer.', 'siege', [porteB]),
  chapter('L’enquête', 'Blue Team : remonter du premier mail au rapport.', 'siege', [
    enquete.fauxMail, enquete.enveloppe, enqueteMail, enquete.quiAClique, enquete.pieceJointe, enquete.photoBavarde, enquete.preuves, enquete.chronologie, enquete.dossier,
  ]),
]
export const MISSIONS: Mission[] = CHAPTERS.flatMap((c) => c.missions)
export const siteOf = (id: string): SiteId => CHAPTERS.find((c) => c.missions.some((m) => m.id === id))!.site

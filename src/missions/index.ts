import type { Mission } from '../engine/mission'
import { autreCote } from './autre-cote'
import * as un from './chapitre1'
import type { Chapter } from './chapters'
import { DEMOS } from './demos'
import { enqueteMail } from './enquete-mail'
import { imprimante } from './imprimante'
import { intrus } from './intrus'
import { mails } from './mails'
import { porteB } from './porte-b'
import { premierJour } from './premier-jour'

/** Dans l'ordre de la campagne. Le premier niveau d'un chapitre est toujours ouvert ; réussir un niveau ouvre le suivant. */
const chapter = (title: string, role: string, missions: Mission[]): Chapter => ({
  title, role, missions: missions.map((m, i) => ({ ...m, open: m.open || !i, demos: m.demos ?? DEMOS[m.id] })),
})

export const CHAPTERS: Chapter[] = [
  chapter('Le réseau', 'Technicien : comprendre et dépanner.', [
    premierJour, un.terminal, un.sousReseau, imprimante, un.sansAdresse, autreCote, un.nomPerdu, un.uneAdresse, mails, un.codesWeb, un.fouille, intrus, un.panneGenerale,
  ]),
  chapter('L’attaque', 'Red Team : ouvrir une porte pour mieux la fermer.', [porteB]),
  chapter('L’enquête', 'OSINT : trouver des preuves.', [enqueteMail]),
]
export const MISSIONS: Mission[] = CHAPTERS.flatMap((c) => c.missions)

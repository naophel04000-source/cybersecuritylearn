import type { Mission } from '../engine/mission'
import { autreCote } from './autre-cote'
import { enqueteMail } from './enquete-mail'
import { imprimante } from './imprimante'
import { intrus } from './intrus'
import { mails } from './mails'
import { porteB } from './porte-b'
import { premierJour } from './premier-jour'

/** Dans l'ordre de la campagne : réussir une mission ouvre la suivante. */
export const MISSIONS: Mission[] = [premierJour, imprimante, autreCote, mails, intrus, enqueteMail, porteB]

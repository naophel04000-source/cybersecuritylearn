import type { Mission } from '../engine/mission'
import { premierJour } from './premier-jour'

/** Dans l'ordre de la campagne : réussir une mission ouvre la suivante. */
export const MISSIONS: Mission[] = [premierJour]

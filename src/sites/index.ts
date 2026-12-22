import type { Network } from '../engine/network'

/** Le web du jeu : domaine, puis chemin, puis HTML. Une fonction reçoit le réseau de la partie. */
export type Site = Record<string, string | ((net: Network) => string)>
export const SITES: Record<string, Site> = {}

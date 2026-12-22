import type { Network } from '../engine/network'
import { ancre } from './ancre'
import { emploi } from './emploi'
import { intranet } from './intranet'
import { meteo } from './meteo'
import { phare } from './phare'
import { quai9 } from './quai9'
import { router } from './router'
import { wiki } from './wiki'

/** Le web du jeu : domaine, puis chemin, puis HTML. Une fonction reçoit le réseau de la partie. */
export type Site = Record<string, string | ((net: Network) => string)>
export const SITES: Record<string, Site> = {
  'intranet.quai9.lan': intranet,
  'router.quai9.lan': router,
  'phare.example': phare,
  'meteo.example': meteo,
  'wiki.example': wiki,
  'quai9.example': quai9,
  'ancre.example': ancre,
  'emploi.example': emploi,
}

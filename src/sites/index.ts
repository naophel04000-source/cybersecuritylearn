import type { Network } from '../engine/network'
import { ancre } from './ancre'
import { bulletin } from './bulletin'
import { emploi } from './emploi'
import { intranet } from './intranet'
import { meteo } from './meteo'
import { monip } from './monip'
import { phare } from './phare'
import { quai9 } from './quai9'
import { router } from './router'
import { wiki } from './wiki'

/** Le web du jeu : domaine, puis chemin, puis HTML. Une fonction reçoit le réseau de la partie. */
type Content = string | { status: number; html: string; plain?: boolean; to?: string }
export type Site = Record<string, Content | ((net: Network) => Content)>
export const SITES: Record<string, Site> = {
  'intranet.quai9.lan': intranet,
  'router.quai9.lan': router,
  'phare.example': phare,
  'meteo.example': meteo,
  'wiki.example': wiki,
  'monip.example': monip,
  'bulletin.example': bulletin,
  'quai9.example': quai9,
  'ancre.example': ancre,
  'emploi.example': emploi,
}

import type { Mission } from '../engine/mission'
import type { SiteId } from './company'

export type Chapter = { title: string; role: string; site: SiteId; missions: Mission[] }

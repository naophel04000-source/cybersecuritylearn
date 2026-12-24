import type { Mission } from '../engine/mission'
import type { SiteId } from './company'

export type Chapter = { title: string; role: string; site: SiteId; /** Ce qui change en arrivant : lu une fois, debout, avant le premier niveau. */ intro: string; missions: Mission[] }

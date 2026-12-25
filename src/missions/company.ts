import type { World } from '../engine/mission'
import type { Device } from '../engine/network'
import { ipOf } from './office'

/** L'entreprise grandit avec la campagne : un petit bureau, trois étages, puis le siège et sa salle serveurs. */
export type SiteId = 'bureau' | 'entreprise' | 'siege'

/** `host` : dernier nombre de son adresse. Les journaux des missions utilisent ces mêmes postes. */
export type Extra = { id: string; name: string; about: string; host?: number; ports?: number[]; os?: Device['os'] }
const desk = (id: string, name: string, host: number, about: string): Extra => ({ id, name: `Poste de ${name}`, about, host })

const LEA = desk('lea', 'Léa', 151, 'Léa prépare la paie. Son écran se verrouille quand elle se lève.')
const NINA = desk('nina', 'Nina', 152, 'Nina suit les livraisons.')
const TIMO = desk('timo', 'Timo', 153, 'Timo conduit la grue. Il passe ici pour ses mails.')
const BACKUP: Extra = { id: 'sauvegardes', name: 'Sauvegardes', about: 'Il garde une copie de tout, chaque nuit.', host: 17, ports: [22] }
const FLOOR: Extra = { id: 'switch-etage', name: 'Switch d’étage', about: 'Il relie les postes de l’étage au switch central. Il se règle à distance, par ssh.', host: 2, ports: [22], os: 'ios' }
const WIFI: Extra = { id: 'borne', name: 'Borne Wi-Fi', about: 'Elle relie les téléphones et les portables, sans câble.', host: 160 }

export const EXTRAS: Record<SiteId, Extra[]> = {
  bureau: [],
  entreprise: [LEA, NINA, TIMO, BACKUP, FLOOR, WIFI],
  siege: [
    LEA, NINA, TIMO, BACKUP, FLOOR, WIFI,
    desk('oda', 'Oda', 154, 'Oda est cheffe de quai. Elle surveille le port avec toi.'),
    desk('marc', 'Marc', 155, 'Marc dirige Quai 9. Les faux mails signent souvent de son nom.'),
    { id: 'accueil', name: 'Accueil', about: 'Le premier poste que voit un visiteur, et le premier visé par les faux mails.', host: 156 },
    { id: 'base', name: 'Base de données', about: 'Les clients et les colis sont ici.', host: 18, ports: [22] },
    { id: 'fichiers', name: 'Fichiers partagés', about: 'Un serveur : il garde les dossiers de toute l’entreprise.', host: 19, ports: [22] },
    { id: 'annuaire', name: 'Annuaire', about: 'Un serveur Windows : il connaît chaque compte et chaque PC de l’entreprise.', host: 16, ports: [22], os: 'windows' },
    { id: 'switch-haut', name: 'Switch du deuxième', about: 'Il relie la salle de surveillance au switch central.' },
    { id: 'parefeu', name: 'Pare-feu', about: 'Il trie ce qui arrive d’Internet. Le serveur a aussi le sien : ufw.' },
    { id: 'router-secours', name: 'Router de secours', about: 'Il prend le relais si le premier tombe en panne.' },
    { id: 'ecrans', name: 'Mur d’écrans', about: 'Les alertes de toute l’entreprise, au même endroit. C’est un SOC.' },
  ],
}

/** Ajoute au réseau les vrais appareils du lieu : ils ont une adresse et répondent au ping. */
export function grow(w: World, site: SiteId): World {
  const lan = ipOf(w, 'router').replace(/\d+$/, '')
  const { gateway } = w.net.devices.find((d) => d.id === 'imprimante')!
  for (const { id, name, host, ports, os } of EXTRAS[site])
    if (host) w.net.devices.push({ id, name, gateway, ports, ...(os && { os }), nics: [{ dev: 'eth0', ip: `${lan}${host}`, prefix: 24, mac: `02:00:5e:00:09:${host.toString(16).padStart(2, '0')}`, lan: 'bureau' }] })
  // Les deux appareils qui ne sont pas sous Linux ont un nom, pour s'y connecter sans chercher leur adresse.
  for (const [host, id] of [['switch', 'switch-etage'], ['annuaire', 'annuaire']] as const) if (w.net.dns && w.net.devices.some((d) => d.id === id)) w.net.dns[`${host}.quai9.lan`] = ipOf(w, id)
  return w
}

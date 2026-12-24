import type { Proc } from './host'
import type { Response } from './http'
import type { Network } from './network'
import type { Output } from './terminal'

/** Contrat partagé : un poste a son propre disque, son utilisateur et son historique. */
export type FileNode =
  | { type: 'file'; content: string; mode: number; owner: string; /** Taille annoncée d'un gros fichier dont le contenu n'est pas simulé : une vidéo, une archive. */ size?: number }
  | { type: 'dir'; entries: Record<string, FileNode>; mode: number; owner: string }

export type Machine = {
  device: string
  hostname: string
  user: string
  home: string
  cwd: string
  root: FileNode & { type: 'dir' }
  history: string[]
  /** Adresses déjà jointes : remplit la table ARP. */
  contacted: string[]
  /** Services arrêtés ou relancés par le joueur, avec la configuration lue au démarrage. */
  services?: Record<string, { on: boolean; enabled: boolean; conf?: string }>
  /** Configuration lue au premier démarrage, avant toute modification. */
  boot?: Record<string, string>
  /** Ports des services installés, et processus ajoutés par la mission. */
  listens?: number[]
  procs?: Proc[]
}

export type ShellOutput = Output & {
  /** Fichier à ouvrir dans l'éditeur (nano). */
  edit?: string
  exit?: boolean
  /** Machine scannée par nmap. */
  scan?: string
  /** Page obtenue par curl. */
  web?: Response
}

export type Shell = {
  create: (net: Network, device: string) => Machine
  /** Modifie `machine` (dossier courant, fichiers, historique) et renvoie ce qui s'affiche. */
  execute: (machine: Machine, net: Network, input: string) => ShellOutput
  /** Complétion par Tab : la ligne complétée, et les possibilités s'il y en a plusieurs. */
  complete: (machine: Machine, input: string) => { value: string; options: string[] }
  prompt: (machine: Machine) => string
  /** Vrai quand la prochaine ligne est un mot de passe : elle ne s'affiche pas. */
  secret: (machine: Machine) => boolean
  /** La machine que ce terminal pilote : une autre après `ssh`. */
  current: (machine: Machine) => Machine
  readFile: (machine: Machine, path: string) => string | null
  /** Renvoie un message d'erreur, ou null si c'est écrit. */
  writeFile: (machine: Machine, path: string, content: string) => string | null
}

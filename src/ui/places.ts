import { isClientPc } from '../engine/network'
import type { SiteId } from '../missions/company'

export type Point = { x: number; y: number }
export type Points = [number, number][]

/** Ce qu'il faut savoir d'un objet pour l'utiliser : le sol où son dessin est posé, sa zone cliquable, où se tenir, où va son étiquette. */
type Kind = { floor: number; box: [x: number, y: number, w: number, h: number]; stand: number; dir: 1 | -1; spot: [number, number] }
const kinds = <K extends string>(k: Record<K, Kind>) => k
export const KINDS = kinds({
  bureau: { floor: 246, box: [186, 166, 112, 80], stand: 160, dir: 1, spot: [230, 132] },
  imprimante: { floor: 246, box: [558, 168, 84, 78], stand: 548, dir: 1, spot: [600, 132] },
  serveur: { floor: 420, box: [140, 326, 64, 94], stand: 216, dir: -1, spot: [172, 300] },
  baies: { floor: 420, box: [0, 286, 196, 134], stand: 208, dir: -1, spot: [98, 292] },
  switch: { floor: 420, box: [360, 322, 80, 46], stand: 350, dir: 1, spot: [400, 300] },
  coeur: { floor: 420, box: [364, 300, 72, 120], stand: 350, dir: 1, spot: [400, 292] },
  router: { floor: 420, box: [604, 312, 74, 54], stand: 594, dir: 1, spot: [640, 300] },
  parefeu: { floor: 420, box: [0, 322, 66, 46], stand: -10, dir: 1, spot: [33, 300] },
  etabli: { floor: 420, box: [246, 352, 82, 68], stand: 236, dir: 1, spot: [290, 474] },
  intrus: { floor: 420, box: [486, 386, 68, 40], stand: 474, dir: 1, spot: [520, 456] },
  ecrans: { floor: 246, box: [0, 112, 226, 92], stand: 113, dir: 1, spot: [113, 100] },
  borne: { floor: 246, box: [0, 106, 50, 26], stand: 25, dir: 1, spot: [25, 100] },
  camera: { floor: 430, box: [844, 212, 72, 54], stand: 846, dir: 1, spot: [880, 196] },
  phare: { floor: 430, box: [1030, 124, 120, 306], stand: 964, dir: 1, spot: [1090, 112] },
})
export type KindId = keyof typeof KINDS

type Placed = { kind: KindId; dx: number; dy: number; box: Kind['box']; stand: Point & { dir: 1 | -1 }; spot: [number, number] }
export type Site = {
  /** Cadre du dessin : x, y, largeur, hauteur. */
  box: [number, number, number, number]
  /** Ce qu'il faut voir en marchant : gauche, haut, droite. */
  view: [number, number, number]
  /** Les étages, du bas vers le haut. */
  levels: { y: number; from: number; to: number }[]
  /** Entre deux étages, x en bas puis en haut. Deux x égaux : un ascenseur. */
  shafts: [number, number][]
  start: Point
  /** Plus c'est grand, plus on marche vite. */
  pace: number
  places: Record<string, Placed>
  cables: Record<string, Points>
}

/** Tous les PC des clients se posent au même endroit : l'établi. */
export const slot = (id: string) => (isClientPc(id) ? 'etabli' : id)
export const QUAY = { y: 430, from: 790, to: 970 }
export const levelY = (level: number) => 420 - 174 * level
/** Pose un objet à l'étage `level`, décalé de `dx`. Sur le quai, rien ne bouge. */
function put(kind: KindId, dx = 0, level = 0, spot?: [number, number]): Placed {
  const k = KINDS[kind]
  const base = k.floor === QUAY.y ? QUAY.y : levelY(level)
  const dy = base - k.floor
  const [x, y, w, h] = k.box
  return { kind, dx, dy, box: [x + dx, y + dy, w, h], stand: { x: k.stand + dx, y: base, dir: k.dir }, spot: spot ?? [k.spot[0] + dx, k.spot[1] + dy] }
}
const OUTSIDE = { camera: put('camera'), phare: put('phare') }
/** Du router vers le quai, sous le plancher. */
const outside = (x: number): Record<string, Points> => ({
  'router>camera': [[x + 10, 358], [x + 10, 447], [880, 447], [880, 250]],
  'router>phare': [[x - 8, 358], [x - 8, 463], [1090, 463], [1090, 400]],
})
/** D'un appareil au switch central : dans le plancher, puis par la gaine de l'étage. */
const down = (x: number, level: number, core: number, riser?: number): Points =>
  riser === undefined || level < 2 ? [[x, levelY(level) - 10], [x, 262], [core, 262], [core, 334]] : [[x, levelY(level) - 10], [x, levelY(level) + 16], [riser, levelY(level) + 16], [riser, 262], [core, 262], [core, 334]]

const LIFT = 10
const RISER = -96

export const SITES: Record<SiteId, Site> = {
  bureau: {
    box: [0, 0, 1200, 520], view: [40, 60, 1180],
    levels: [{ y: 420, from: 96, to: 764 }, { y: 246, from: 96, to: 668 }],
    shafts: [[748, 668]], start: { x: 700, y: 420 }, pace: 1.35,
    places: { poste: put('bureau', 0, 1), imprimante: put('imprimante', 0, 1), serveur: put('serveur'), switch: put('switch'), router: put('router'), etabli: put('etabli'), intrus: put('intrus'), ...OUTSIDE },
    cables: {
      'poste>switch': [[230, 236], [230, 262], [392, 262], [392, 334]],
      'imprimante>switch': [[600, 236], [600, 262], [408, 262], [408, 334]],
      'serveur>switch': [[196, 346], [372, 346]],
      'etabli>switch': [[310, 386], [310, 372], [386, 372], [386, 356]],
      'intrus>switch': [[520, 408], [414, 408], [414, 356]],
      'switch>router': [[428, 346], [614, 346]],
      ...outside(640),
    },
  },
  entreprise: {
    box: [-480, -140, 1680, 660], view: [-460, -116, 1180],
    levels: [{ y: 420, from: -404, to: 764 }, { y: 246, from: -404, to: 752 }, { y: 72, from: -404, to: 290 }],
    shafts: [[LIFT, LIFT], [LIFT, LIFT]], start: { x: 320, y: 420 }, pace: 1.35,
    places: {
      poste: put('bureau', -500, 2, [-270, -80]), imprimante: put('imprimante', -210, 1, [390, 110]), serveur: put('baies', -330, 0, [-232, 474]), switch: put('coeur', -230), router: put('router', -200, 0, [440, 480]), camera: OUTSIDE.camera, phare: put('phare', 0, 0, [990, 30]),
      lea: put('bureau', -550, 1), nina: put('bureau', -40, 1), timo: put('bureau', 400, 1),
      sauvegardes: put('serveur', -260), 'switch-etage': put('switch', RISER - 400, 1), borne: put('borne', 200, 2),
    },
    cables: {
      'poste>switch': down(-270, 2, 162, RISER), 'lea>switch': down(-320, 1, 162), 'nina>switch': down(190, 1, 170),
      'timo>switch': down(630, 1, 178), 'imprimante>switch': down(390, 1, 178), 'borne>switch': [[225, -40], [225, 88], [RISER, 88], [RISER, 262], [162, 262], [162, 334]],
      'serveur>switch': [[-232, 296], [-232, 266], [166, 266], [166, 334]], 'sauvegardes>switch': [[-88, 334], [-88, 266], [166, 266], [166, 334]],
      'switch-etage>switch': [[RISER, 182], [RISER, 262], [162, 262], [162, 334]], 'switch>router': [[202, 346], [414, 346]], ...outside(440),
    },
  },
  siege: {
    box: [-960, -310, 2160, 830], view: [-940, -290, 1180],
    levels: [{ y: 420, from: -884, to: 764 }, { y: 246, from: -884, to: 752 }, { y: 72, from: -884, to: 752 }, { y: -102, from: -384, to: 386 }],
    shafts: [[LIFT, LIFT], [LIFT, LIFT], [LIFT, LIFT]], start: { x: 264, y: 420 }, pace: 1.7,
    places: {
      poste: put('bureau', -640, 2, [-410, -80]), imprimante: put('imprimante', -350, 1, [250, 110]), serveur: put('baies', -420, 0, [-322, 474]), switch: put('coeur', -290), router: put('router', -140, 0, [500, 480]), camera: put('camera', 0, 0, [880, 220]), phare: put('phare', 0, 0, [900, -10]),
      lea: put('bureau', -1010, 1), nina: put('bureau', -820, 1), timo: put('bureau', -630, 1), marc: put('bureau', -440, 1), oda: put('bureau', -440, 2), accueil: put('bureau', 430, 0),
      ecrans: put('ecrans', -850, 2), annuaire: put('serveur', -755), base: put('serveur', -690), fichiers: put('serveur', -625), sauvegardes: put('serveur', -320),
      'switch-etage': put('switch', RISER - 400, 1), 'switch-haut': put('switch', RISER - 400, 2), parefeu: put('parefeu', 210), 'router-secours': put('router', -265), borne: put('borne', 200, 3),
    },
    cables: {
      'poste>switch': down(-410, 2, 102, RISER), 'oda>switch': down(-210, 2, 102, RISER),
      'lea>switch': down(-780, 1, 102), 'nina>switch': down(-590, 1, 102), 'timo>switch': down(-400, 1, 102), 'marc>switch': down(-210, 1, 102),
      'imprimante>switch': down(250, 1, 118), 'accueil>switch': [[660, 410], [660, 262], [118, 262], [118, 334]], 'borne>switch': [[225, -214], [225, -86], [RISER, -86], [RISER, 262], [102, 262], [102, 334]],
      'serveur>switch': [[-322, 296], [-322, 266], [106, 266], [106, 334]], 'annuaire>switch': [[-583, 334], [-583, 266], [106, 266], [106, 334]], 'base>switch': [[-518, 334], [-518, 266], [106, 266], [106, 334]],
      'fichiers>switch': [[-453, 334], [-453, 266], [106, 266], [106, 334]], 'sauvegardes>switch': [[-148, 334], [-148, 266], [106, 266], [106, 334]],
      'switch-etage>switch': [[RISER, 182], [RISER, 262], [102, 262], [102, 334]], 'switch>router': [[142, 346], [474, 346]], ...outside(500),
    },
  },
}

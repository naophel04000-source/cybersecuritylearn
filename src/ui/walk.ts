export type Point = { x: number; y: number }

const UP = 246
const DOWN = 420
/** Coins et passages : `palier` et `pied` tiennent l'escalier, `seuil` et `quai` la porte. */
const NODES = {
  gauche: { x: 96, y: UP }, palier: { x: 668, y: UP },
  fond: { x: 96, y: DOWN }, pied: { x: 748, y: DOWN }, seuil: { x: 764, y: DOWN },
  quai: { x: 790, y: 430 }, bord: { x: 970, y: 430 },
} satisfies Record<string, Point>
type Node = keyof typeof NODES
export const LINKS: [Node, Node][] = [
  ['gauche', 'palier'], ['palier', 'pied'], ['fond', 'pied'], ['pied', 'seuil'], ['seuil', 'quai'], ['quai', 'bord'],
]
export const START: Point = { x: 700, y: DOWN }

/** Où se tenir pour utiliser chaque appareil, et de quel côté regarder. */
export const STANDS: Record<string, Point & { dir: 1 | -1 }> = {
  poste: { x: 160, y: UP, dir: 1 }, imprimante: { x: 548, y: UP, dir: 1 },
  serveur: { x: 216, y: DOWN, dir: -1 }, switch: { x: 350, y: DOWN, dir: 1 }, router: { x: 594, y: DOWN, dir: 1 },
  intrus: { x: 474, y: DOWN, dir: 1 }, camera: { x: 846, y: 430, dir: 1 }, phare: { x: 964, y: 430, dir: 1 },
}

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
/** Le tronçon qui porte ce point. */
export const linkAt = (p: Point) => LINKS.find(([a, b]) => gap(NODES[a], p) + gap(p, NODES[b]) - gap(NODES[a], NODES[b]) < 0.01)
export const onStairs = (p: Point) => p.y > UP && p.y < DOWN

/** Le sol de la pièce visée : un clic au mur ou au ciel mène juste en dessous. */
export function floor({ x, y }: Point): Point {
  const [a, b] = x > 777 ? [NODES.quai, NODES.bord] : y < 256 ? [NODES.gauche, NODES.palier] : [NODES.fond, NODES.seuil]
  return { x: Math.min(b.x, Math.max(a.x, x)), y: a.y }
}

/** Points de passage de `from` à `to`, tous deux sur un tronçon. */
export function route(from: Point, to: Point): Point[] {
  const start = linkAt(from)
  const goal = linkAt(to)
  if (!start || !goal) return []
  if (start === goal) return [to]
  const queue: Node[][] = start.map((n) => [n])
  const seen = new Set<Node>(start)
  for (const path of queue) {
    const last = path.at(-1)!
    if (goal.includes(last)) return [...path.map((n) => NODES[n]), to]
    for (const link of LINKS) {
      if (!link.includes(last)) continue
      const next = link[0] === last ? link[1] : link[0]
      if (!seen.has(next)) queue.push([...path, next])
      seen.add(next)
    }
  }
  return []
}

export const distance = (from: Point, to: Point) => route(from, to).reduce((sum, p, i, all) => sum + gap(i ? all[i - 1]! : from, p), 0)

/** Jusqu'où mène une touche maintenue. Dans l'escalier, qui monte vers la gauche, les côtés le prolongent. */
export function toward(dir: 'left' | 'right' | 'up' | 'down', p: Point): Point {
  if (dir === 'left') return p.y < DOWN ? NODES.gauche : NODES.fond
  if (dir === 'right') return p.y <= UP ? NODES.palier : NODES.bord
  if (dir === 'up') return p.y <= UP ? p : NODES.palier
  return p.y >= DOWN ? p : NODES.pied
}

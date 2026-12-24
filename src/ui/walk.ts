import { QUAY, type Point, type Site } from './places'

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** Les sols, escaliers et ascenseurs d'un lieu, et comment on s'y déplace. */
export function walker({ levels, shafts }: Site) {
  const ground = levels[0]!
  const quay: [Point, Point] = [{ x: QUAY.from, y: QUAY.y }, { x: QUAY.to, y: QUAY.y }]
  /** Les nœuds de chaque étage, de gauche à droite : ses bouts, et les pieds et paliers qui s'y trouvent. */
  const rows: Point[][] = levels.map(({ y, from, to }, i) =>
    [...new Set([from, shafts[i - 1]?.[1] ?? from, shafts[i]?.[0] ?? from, to])].sort((a, b) => a - b).map((x) => ({ x, y })))
  const node = (level: number, x: number) => rows[level]!.find((n) => n.x === x)!
  const links: [Point, Point][] = [
    ...rows.flatMap((row) => row.slice(1).map((n, i): [Point, Point] => [row[i]!, n])),
    ...shafts.map(([low, high], i): [Point, Point] => [node(i, low), node(i + 1, high)]),
    [rows[0]!.at(-1)!, quay[0]], quay,
  ]
  /** Le tronçon qui porte ce point. */
  const linkAt = (p: Point) => links.find(([a, b]) => gap(a, p) + gap(p, b) - gap(a, b) < 0.01)
  /** Entre deux étages, et dans quoi. */
  const between = (p: Point): 'stairs' | 'lift' | null => {
    if (p.y >= ground.y || levels.some((l) => l.y === p.y)) return null
    const shaft = shafts[levels.findIndex((l) => l.y < p.y) - 1]
    return shaft && shaft[0] === shaft[1] ? 'lift' : 'stairs'
  }

  /** Le sol de la pièce visée : un clic au mur ou au ciel mène juste en dessous. */
  function floor({ x, y }: Point): Point {
    const on = x > 777 ? QUAY : levels.findLast((l) => y < l.y + 10 && x > l.from - 100 && x < l.to + 100) ?? ground
    return { x: Math.min(on.to, Math.max(on.from, x)), y: on.y }
  }

  /** Points de passage de `from` à `to`, tous deux sur un tronçon. */
  function route(from: Point, to: Point): Point[] {
    const start = linkAt(from)
    const goal = linkAt(to)
    if (!start || !goal) return []
    if (start === goal) return [to]
    const queue: Point[][] = start.map((n) => [n])
    const seen = new Set<Point>(start)
    for (const path of queue) {
      const last = path.at(-1)!
      if (goal.includes(last)) return [...path, to]
      for (const link of links) {
        if (!link.includes(last)) continue
        const next = link[0] === last ? link[1] : link[0]
        if (!seen.has(next)) queue.push([...path, next])
        seen.add(next)
      }
    }
    return []
  }
  const distance = (from: Point, to: Point) => route(from, to).reduce((sum, p, i, all) => sum + gap(i ? all[i - 1]! : from, p), 0)

  /** Jusqu'où mène une touche maintenue. Entre deux étages, gauche mène en haut et droite en bas, comme l'escalier. */
  function toward(dir: 'left' | 'right' | 'up' | 'down', p: Point): Point {
    const at = levels.findIndex((l) => l.y === p.y)
    const above = levels.findIndex((l) => l.y < Math.min(p.y, ground.y))
    const up = above < 0 ? null : node(above, shafts[above - 1]![1])
    const below = levels.findLastIndex((l) => l.y > p.y)
    const low = below < 0 ? null : node(below, shafts[below]![0])
    const level = p.y >= ground.y ? 0 : at
    if (dir === 'left') return rows[level < 0 ? above : level]![0]!
    if (dir === 'right') return level > 0 ? rows[level]!.at(-1)! : quay[1]
    if (dir === 'up') return up ?? p
    return low ?? p
  }
  return { linkAt, between, floor, route, distance, toward }
}

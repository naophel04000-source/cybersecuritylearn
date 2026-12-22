import { expect, test } from 'vitest'
import { distance, floor, linkAt, route, START, STANDS, toward, type Point } from './walk'

const stairs = { x: 708, y: 333 }
const places: Point[] = [START, stairs, { x: 777, y: 425 }, ...Object.values(STANDS)]
const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

test('chaque appareil est accessible de partout, sans traverser mur ni plancher', () => {
  for (const from of places)
    for (const to of Object.values(STANDS)) {
      const path = route(from, to)
      expect(path.at(-1)).toEqual(to)
      // Chaque pas reste sur un sol, l'escalier ou le seuil.
      path.forEach((p, i) => expect(linkAt(middle(i ? path[i - 1]! : from, p))).toBeDefined())
    }
})

test('le chemin est direct', () => {
  expect(route(STANDS.serveur!, STANDS.router!)).toEqual([STANDS.router])
  expect(distance(STANDS.camera!, STANDS.phare!)).toBe(118)
  expect(route(stairs, STANDS.poste!)).toHaveLength(2)
})

test('un clic hors du sol mène au sol de la pièce', () => {
  expect(floor({ x: 300, y: 120 })).toEqual({ x: 300, y: 246 })
  expect(floor({ x: 300, y: 280 })).toEqual({ x: 300, y: 420 })
  expect(floor({ x: 1500, y: 20 })).toEqual({ x: 970, y: 430 })
  for (const x of [-500, 90, 420, 700, 770, 785, 3000])
    for (const y of [-90, 200, 300, 900]) expect(linkAt(floor({ x, y }))).toBeDefined()
})

test('les flèches prennent l’escalier', () => {
  expect(route(START, toward('up', START)).at(-1)!.y).toBe(246)
  expect(toward('down', START)).toEqual(START)
  expect(toward('left', stairs).y).toBe(246)
  expect(toward('right', stairs).y).toBe(430)
})

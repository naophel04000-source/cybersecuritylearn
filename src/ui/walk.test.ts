import { describe, expect, test } from 'vitest'
import { EXTRAS, type SiteId } from '../missions/company'
import { SITES, type Point } from './places'
import { walker } from './walk'

const middle = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

describe.each(Object.keys(SITES) as SiteId[])('%s', (id) => {
  const site = SITES[id]
  const { linkAt, route, floor } = walker(site)
  const stands = Object.values(site.places).map((p) => p.stand)

  test('chaque appareil est accessible de partout, sans traverser mur ni plancher', () => {
    const [low, high] = site.shafts[0]!
    const between = middle({ x: low, y: site.levels[0]!.y }, { x: high, y: site.levels[1]!.y })
    for (const from of [site.start, between, { x: 777, y: 425 }, ...stands])
      for (const to of stands) {
        const path = route(from, to)
        expect(path.at(-1)).toEqual(to)
        // Chaque pas reste sur un sol, l'escalier, l'ascenseur ou le seuil.
        path.forEach((p, i) => expect(linkAt(middle(i ? path[i - 1]! : from, p))).toBeDefined())
      }
  })

  test('un clic n’importe où mène à un sol', () => {
    for (const x of [-3000, -500, 90, 420, 700, 770, 785, 3000])
      for (const y of [-900, -90, 200, 300, 900]) expect(linkAt(floor({ x, y }))).toBeDefined()
  })

  test('chaque appareil du lieu a sa place, et une seule', () => {
    for (const extra of EXTRAS[id]) expect(site.places[extra.id]).toBeDefined()
    const boxes = Object.values(site.places).map((p) => p.box)
    boxes.forEach(([x, y, w, h], i) => boxes.slice(i + 1).forEach(([a, b, c, d]) => expect(x < a + c && a < x + w && y < b + d && b < y + h).toBe(false)))
  })
})

const { distance, floor, route, toward } = walker(SITES.bureau)
const { start, places } = SITES.bureau
const stand = (id: string) => places[id]!.stand
const stairs = { x: 708, y: 333 }

test('le chemin est direct', () => {
  expect(route(stand('serveur'), stand('router'))).toEqual([stand('router')])
  expect(distance(stand('camera'), stand('phare'))).toBe(118)
  expect(route(stairs, stand('poste'))).toHaveLength(2)
})

test('un clic hors du sol mène au sol de la pièce', () => {
  expect(floor({ x: 300, y: 120 })).toEqual({ x: 300, y: 246 })
  expect(floor({ x: 700, y: 120 })).toEqual({ x: 668, y: 246 })
  expect(floor({ x: 300, y: 280 })).toEqual({ x: 300, y: 420 })
  expect(floor({ x: 1500, y: 20 })).toEqual({ x: 970, y: 430 })
})

test('les flèches prennent l’escalier, puis l’ascenseur', () => {
  expect(route(start, toward('up', start)).at(-1)!.y).toBe(246)
  expect(toward('down', start)).toEqual(start)
  expect(toward('up', stand('camera')).y).toBe(246)
  expect(toward('left', stairs).y).toBe(246)
  expect(toward('right', stairs).y).toBe(430)
  const tower = walker(SITES.siege)
  expect(tower.toward('up', { x: 10, y: 72 }).y).toBe(-102)
  expect(tower.toward('up', { x: 10, y: -102 }).y).toBe(-102)
  expect(tower.toward('down', { x: 10, y: 72 }).y).toBe(246)
  expect([tower.between({ x: 10, y: 150 }), tower.between({ x: 10, y: 72 })]).toEqual(['lift', null])
})

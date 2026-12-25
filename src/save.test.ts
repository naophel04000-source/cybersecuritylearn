import { beforeEach, describe, expect, it } from 'vitest'
import { clean, load, loadMachines, pack, replace, store, storeMachines, unpack, type Save } from './save'

const kept = new Map<string, string>()
Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } })
beforeEach(() => kept.clear())

const game: Save = { mission: 'cable', progress: { seed: 7, step: 2, hints: 1, spent: 5 }, best: { 'premier-jour': 80, cable: 110 }, zoom: 1.15, mute: true, pins: { cards: [{ key: 'a', title: 'A' }], links: { a: 'b' } }, demos: ['cable:0'], daily: { day: '2026-12-24', picks: ['x'], done: [], last: { x: '2026-12-20' }, xp: 25 } }

describe('la sauvegarde', () => {
  it('se retrouve telle quelle, sur ce navigateur ou par un fichier', () => {
    store(game)
    storeMachines(7, {})
    expect(load()).toEqual(game)
    const packed = unpack(pack())!
    replace()
    expect(load().best).toEqual({})
    replace(packed)
    expect(load()).toEqual(game)
  })
  it('garde ce qui est sain et jette le reste', () => {
    expect(clean({ ...game, progress: { seed: 7, step: -3, hints: 0, spent: 0 } }).progress).toBeUndefined()
    expect(clean({ ...game, progress: { seed: 7, step: 0, hints: 9, spent: 0 } }).progress).toBeUndefined()
    expect(clean({ ...game, best: { cable: 'abc', stock: NaN, terminal: 80 } }).best).toEqual({ terminal: 80 })
    expect(clean({ ...game, best: 60 }).best).toEqual({ 'premier-jour': 60 })
    expect(clean({ ...game, demos: 5, pins: { cards: null }, daily: {} })).toMatchObject({ demos: [], pins: { cards: [], links: {} }, daily: undefined, mission: 'cable' })
  })
  it.each(['', 'null', '[1]', '3', '{"partie":{}}', '{"jeu":"autre","partie":{}}', '{"jeu":"quai-neuf"}'])('refuse le fichier « %s »', (text) => expect(unpack(text)).toBeNull())
  it('s’ouvre même si le navigateur a gardé n’importe quoi', () => {
    for (const text of ['nimporte', 'null', '[1]', '"a"', '{"machines":{"poste":null},"seed":7}', '{"machines":null,"seed":7}']) {
      kept.set('quai-neuf:v1', text)
      kept.set('quai-neuf:postes', text)
      expect(load().best).toEqual({})
      expect(loadMachines(7)).toEqual({})
    }
  })
})

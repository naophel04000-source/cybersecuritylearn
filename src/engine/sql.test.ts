import { expect, it } from 'vitest'
import { select } from './sql'

const rows = [{ nom: 'ines', code: '1111' }, { nom: 'timo', code: '2222' }]
const ask = (nom: string, code = 'x') => select(`SELECT nom FROM agents WHERE nom = '${nom}' AND code = '${code}'`, 'agents', rows)

it('répond comme une vraie base', () => {
  expect(ask('timo', '2222')).toEqual(['timo'])
  expect(ask('timo', '1111')).toEqual([])
  expect(ask("l''ami")).toEqual([])
})
it.each(["' OR 1=1 --", "' or 1=1-- -", "' OR 'a'='a' --", "timo' --", "x' OR NOT 1=2 --", "' OR nom LIKE 't%' --", "' UNION SELECT 'pirate' --", "' OR true; --"])('se laisse injecter par %s', (p) => {
  expect(ask(p).length).toBeGreaterThan(0)
})
it('le code aussi : AND passe avant OR', () => {
  expect(ask('x', "' OR '1'='1")).toEqual(['ines', 'timo'])
  expect(ask("' OR '1'='1", 'x')).toEqual([])
})
it('explique une requête cassée', () => {
  expect(() => ask("'")).toThrow(/syntax error|unrecognized/)
  expect(() => ask("' OR foo=1 --")).toThrow('no such column: foo')
  expect(() => ask("' UNION SELECT 1,2 --")).toThrow('same number')
  expect(() => ask("' OR --")).toThrow('incomplete input')
})
it('un paramètre reste du texte', () => {
  const safe = (nom: string, code: string) => select('SELECT nom FROM agents WHERE nom = ? AND code = ?', 'agents', rows, [nom, code])
  expect(safe("' OR 1=1 --", 'x')).toEqual([])
  expect(safe('ines', '1111')).toEqual(['ines'])
})

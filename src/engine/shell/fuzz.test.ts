import { expect, it } from 'vitest'
import { office, random } from '../../missions/office'
import { shell } from '.'

const WORDS = ['ls', 'cat', 'cd', 'rm -rf', 'cp -r', 'mv', 'echo', 'grep', 'sort', 'head -n', 'cut -d', 'find', 'chmod', 'sudo', 'curl', 'ping', 'nc -zv', 'mkdir -p', 'touch', 'nano', 'tail', 'uniq -c', 'traceroute', 'man', 'ip', 'history',
  '/', '/*', '..', '.', '~', '*', '__proto__', 'constructor', '-1', '-', '--', 'a b', '"', "'", '\\', '$HOME', '$x', '|', '>', '>>', '<', ';', '&&', '||', '2>', '/etc/shadow', '/etc/passwd', '755', 'u+x', 'notes.txt', '[', '(', '10.0.0.1', 'router.quai9.lan', '80', 'é']

it('ne plante sur aucune saisie, et son disque survit à une sauvegarde', () => {
  const { net } = office(7)
  const pick = random(42)
  let m = shell.create(net, 'poste')
  for (let i = 0; i < 6000; i++) {
    if (i % 200 === 0) m = shell.create(net, i % 400 ? 'serveur' : 'poste')
    const line = Array.from({ length: pick(1, 7) }, () => WORDS[pick(0, WORDS.length - 1)]).join(' ')
    expect(() => { shell.execute(m, net, line); shell.complete(m, line); shell.prompt(m) }, line).not.toThrow()
  }
  expect(Object.keys(m.root.entries).length).toBeGreaterThan(0)
  expect(JSON.parse(JSON.stringify(m)).root.type).toBe('dir')
})

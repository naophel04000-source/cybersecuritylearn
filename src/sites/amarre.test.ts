import { describe, expect, it } from 'vitest'
import { request } from '../engine/http'
import { start, submit } from '../engine/mission'
import { shell } from '../engine/shell'
import { ipOf } from '../missions/office'
import { porteB } from '../missions/porte-b'
import { accounts, isEntry, LOG, noise, ROOT } from './amarre'

function begin(seed = 7) {
  const w = porteB.build(seed, 0)
  const server = (w.net.server = shell.create(w.net, 'serveur'))
  const poste = shell.create(w.net, 'poste')
  const go = (path: string) => request(w.net, 'poste', `http://amarre.quai9.lan${path}`)
  const enter = (nom: string, code = 'x') => go(`/connexion.php?${new URLSearchParams({ nom, code })}`)
  const run = (cmd: string) => shell.execute(server, w.net, cmd).lines.map((l) => l.text)
  const edit = (change: (s: string) => string) => expect(shell.writeFile(server, `${ROOT}/connexion.php`, change(shell.readFile(server, `${ROOT}/connexion.php`)!))).toBeNull()
  return { w, server, poste, go, enter, run, edit, ip: ipOf(w, 'poste') }
}
const FIX = (s: string) => s.replace('query(', 'prepare(').replace("'$nom'", '?').replace("'$code'", '?').replace(/(prepare.*;)/, '$1\n$req->execute([$nom, $code]);')
const check = (g: ReturnType<typeof begin>, step: number) => submit(porteB, { ...start(7), step }, g.w, { kind: 'disk', server: g.server })

describe('attaque', () => {
  it('par injection : la page trahit la requête, puis la porte s’ouvre', () => {
    const g = begin()
    expect(g.go('/')).toMatchObject({ plain: false, html: expect.stringContaining('Amarre 3') })
    expect(g.enter('ines').status).toBe(401)
    const broken = g.enter("'")
    expect(broken.status).toBe(500)
    expect(broken.html).toContain('SELECT nom FROM agents')
    const inside = g.enter("' OR 1=1 -- ")
    expect(inside).toMatchObject({ status: 302 })
    expect(request(g.w.net, 'poste', `${inside.to}&ouvrir=B`).flag).toBe('open')
  })
  it('par la sauvegarde oubliée, que robots.txt trahit', () => {
    const g = begin()
    expect(g.go('/robots.txt')).toMatchObject({ plain: true, html: expect.stringContaining('/sauvegarde/') })
    expect(g.go('/sauvegarde/').html).toContain('href="/sauvegarde/agents.sql"')
    const code = g.go('/sauvegarde/agents.sql').html.match(/'timo', '(\d+)'/)![1]!
    expect(g.enter('timo', code).status).toBe(302)
    expect(noise(g.server, g.ip)).toBeLessThan(10)
  })
  it('ne donne ni les comptes, ni la porte, ni le reste du disque', () => {
    const g = begin()
    expect(g.go('/portes.php?ouvrir=B').status).toBe(401)
    expect(g.go('/connexion.php/../../../lib/amarre/agents.csv').status).toBe(400)
    expect(g.go('/%2e%2e/%2e%2e/lib/amarre/agents.csv').status).toBe(400)
    expect(g.enter("<script>'").html).not.toContain('<script>\'')
  })
  it('trop de bruit : repéré, et les logs tournent', () => {
    const g = begin()
    const flags = Array.from({ length: 10 }, () => g.enter('timo', '0000').flag)
    expect(flags).toEqual([...Array(9).fill(undefined), 'caught'])
    expect(noise(g.server, g.ip)).toBe(0)
    expect(g.run(`grep -c " 401 " ${LOG}.1`)).toEqual(['10'])
  })
  it('nmap : discret seul, bruyant avec -sV', () => {
    const g = begin()
    expect(shell.execute(g.poste, g.w.net, 'nmap amarre.quai9.lan').lines.map((l) => l.text).join()).toContain('80/tcp')
    expect(noise(g.server, g.ip)).toBe(0)
    shell.execute(g.poste, g.w.net, 'nmap -sV amarre.quai9.lan')
    expect(noise(g.server, g.ip)).toBe(24)
  })
})

describe('défense', () => {
  it('grep retrouve l’entrée au milieu du trafic', () => {
    for (let seed = 0; seed < 60; seed++) {
      const g = begin(seed)
      const inside = g.enter("' OR 1=1 -- ")
      request(g.w.net, 'poste', `${inside.to}&ouvrir=B`)
      const say = (cmd: string) => submit(porteB, { ...start(seed), step: 1 }, g.w, { kind: 'output', lines: g.run(cmd) }).error
      expect(say(`cat ${LOG}`)).toContain('noyée')
      expect(say(`tail -5 ${LOG}`)).toContain('pas là')
      expect(say(`grep 302 ${LOG}`)).toBeNull()
      expect(say(`grep ${g.ip} ${LOG} | grep ' 302 '`)).toBeNull()
      for (let i = 0; i < 6; i++) g.enter("' OR 1=1 -- ")
      expect(say(`grep 302 ${LOG} | head -3`)).toBeNull()
      expect(g.run(`grep 302 ${LOG} | head -3`).filter((l) => isEntry(l, g.ip))).toHaveLength(1)
    }
  })
  it('corriger le fichier change vraiment le site', () => {
    const g = begin()
    expect(check(g, 2).error).toContain('n’a pas changé')
    g.edit(() => '')
    expect(check(g, 2).error).toContain('remet l’original')
    g.edit(FIX)
    expect(g.enter("' OR 1=1 -- ").status).toBe(401)
    expect(g.enter('timo', accounts(g.server).find((a) => a.nom === 'timo')!.code).status).toBe(302)
    expect(check(g, 2).error).toBeNull()
  })
  it.each<[string, (s: string) => string, string]>([
    ['un seul ?', (s) => FIX(s).replace('code = ?', "code = '$code'"), 'autant de ?'],
    ['apostrophes gardées autour du ?', (s) => FIX(s).replace('nom = ?', "nom = '?'"), 'enlève les apostrophes'],
    ['execute oublié', (s) => FIX(s).replace(/\$req->execute.*\n/, ''), 'execute'],
    ['point-virgule oublié', (s) => FIX(s).replace('$code]);', '$code])'), ';'],
    ['ordre inversé', (s) => FIX(s).replace('[$nom, $code]', '[$code, $nom]'), 'Timo'],
    ['fetch avant execute', (s) => FIX(s).replace(/(\$req->execute.*\n)([^]*fetch\(\);\n)/, '$2$1'), 'trop tôt'],
    ['crochets oubliés', (s) => FIX(s).replace('[$nom, $code]', '$nom, $code'), 'crochets'],
    ['faute de frappe', (s) => FIX(s).replace('prepare', 'prepar'), 'prepar n’existe pas'],
    ['un seul champ', (s) => FIX(s).replace('nom = ?', "nom = '$nom'").replace('[$nom, $code]', '[$code]'), 'collée'],
    ['corrigé en commentaire', (s) => `${s}\n// ${FIX(s)}`, 'passe encore'],
    ['page cassée', () => '<?php', 'cassée'],
    ['page vidée', () => '', 'remet l’original'],
  ])('refuse une fausse correction : %s', (_, change, message) => {
    const g = begin()
    g.edit(change)
    expect(check(g, 2).error).toContain(message)
  })
  it('accepte les paramètres nommés et une requête rangée dans une variable', () => {
    const g = begin()
    g.edit((s) => s.replace(/\$req = .*/, () => `$sql = "SELECT nom FROM agents WHERE nom = :nom AND code = :code";\n$req = $db->prepare($sql);\n$req->execute(['nom' => $nom, 'code' => $code]);`))
    expect(check(g, 2).error).toBeNull()
  })
  it('la sauvegarde doit vraiment quitter le site', () => {
    const g = begin()
    g.edit(FIX)
    expect(check(g, 3).error).toContain('/sauvegarde/agents.sql')
    g.run(`mv ${ROOT}/sauvegarde/agents.sql ${ROOT}/vieux.txt`)
    expect(check(g, 3).error).toContain('/vieux.txt')
    g.run(`rm ${ROOT}/vieux.txt`)
    expect(check(g, 3).error).toBeNull()
  })
})

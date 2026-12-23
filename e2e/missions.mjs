// Joue les missions 2 à 5 en parallèle, en lisant l'écran comme un joueur. Usage : npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const browser = await chromium.launch()

async function play(mission, script) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.addInitScript((id) => localStorage.length || localStorage.setItem('quai-neuf:v1', JSON.stringify({ mission: id, best: { 'premier-jour': 1, imprimante: 1, 'autre-cote': 1, mails: 1 }, demos: ['imprimante:0', 'autre-cote:0', 'mails:0', 'intrus:0'] })), mission)
  await page.goto(pathToFileURL('dist/index.html').href)
  const device = (name) => page.locator('.spot', { hasText: name }).click()
  let shots = 0
  const game = {
    page,
    goal: (text) => page.locator('h1', { hasText: text }).waitFor({ timeout: 9000 }),
    sit: async () => { await device('Ton poste'); await page.locator('#cmd').waitFor({ timeout: 9000 }) },
    look: async (name) => { await page.getByRole('button', { name: 'Se lever' }).click(); await device(name); await page.locator('.look', { hasText: name }).waitFor({ timeout: 9000 }) },
    cmd: async (text) => { await page.fill('#cmd', text); await page.press('#cmd', 'Enter') },
    log: () => page.locator('.log').innerText(),
    ip: async (name) => (await page.locator('.tag', { hasText: name }).innerText()).match(/[\d.]+$/)[0],
    pick: (name) => page.locator('.choice', { hasText: name }).click(),
    option: (name) => page.locator('.options button', { hasText: name }).click(),
    says: (text) => page.getByText(text).waitFor({ timeout: 9000 }),
    shot: () => page.screenshot({ path: `e2e/out/${mission}-${++shots}.png` }),
  }
  await script(game)
  await game.goal('Mission réussie')
  await game.shot()
  assert.deepEqual(problems, [])
}

await Promise.all([
  play('imprimante', async (g) => {
    await g.sit()
    await g.cmd(`ping ${await g.ip('Imprimante')}`)
    await g.goal('Tape ip neigh')
    await g.cmd('ip neigh')
    assert.match(await g.log(), /FAILED/)
    await g.option('REACHABLE')
    await g.says('Cherche l’adresse que tu viens de tester')
    await g.shot()
    await g.option('FAILED')
    await g.look('Imprimante')
    await g.goal('Retrouve cette MAC')
    await g.shot()
    const mac = await g.page.locator('.look code').innerText()
    await g.sit()
    await g.shot()
    await g.page.fill('#ip', (await g.log()).split('\n').find((l) => l.includes(mac)).split(' ')[0])
    await g.page.press('#ip', 'Enter')
    await g.goal('Vérifie')
    await g.cmd(`ping ${await g.ip('Imprimante')}`)
  }),
  play('autre-cote', async (g) => {
    await g.sit()
    await g.cmd(`ping ${await g.ip('Caméra')}`)
    await g.goal('Cherche-la')
    await g.pick('Router')
    await g.says('Affiche d’abord ta table ARP')
    await g.cmd('ip neigh')
    await g.pick('Caméra')
    await g.says('ton poste ne connaît pas sa MAC')
    await g.shot()
    await g.pick('Router')
    await g.goal('Compare')
    await g.shot()
    await g.option('Les adresses MAC')
    await g.goal('Qui reçoit son paquet')
    await g.pick('Ton poste')
    await g.says('ne peut pas te joindre directement')
    await g.shot()
    await g.pick('Router')
  }),
  play('mails', async (g) => {
    await g.sit()
    const server = await g.ip('Serveur')
    await g.cmd(`ping ${server}`)
    await g.goal('Teste mon port')
    await g.cmd(`nc -zv ${server} 80`)
    await g.says('Regarde la ligne « Réception »')
    await g.shot()
    await g.cmd(`nc -zv ${server} 110`)
    await g.goal('Teste maintenant')
    await g.cmd(`nc -zv ${server} 993`)
    await g.goal('Pourquoi IMAP')
    await g.shot()
    await g.option('restent sur le serveur')
    await g.goal('port d’envoi')
    await g.cmd(`nc -zv ${server} 587`)
  }),
  play('intrus', async (g) => {
    await g.shot()
    await g.sit()
    const camera = await g.ip('Caméra')
    await g.cmd(`ping ${camera}`)
    await g.page.waitForTimeout(500)
    await g.shot()
    await g.goal('Va lire l’étiquette')
    await g.look('Router')
    await g.sit()
    await g.cmd('ip neigh')
    await g.shot()
    await g.option('Elle est différente')
    await g.goal('Trouve à qui')
    await g.pick('Router')
    await g.says('Le router est la victime')
    await g.shot()
    await g.page.getByRole('button', { name: 'Se lever' }).click()
    await g.page.locator('.spot', { hasText: 'Inconnu' }).click() // debout, on le débranche à la main
    await g.goal('vérifie son trajet')
    await g.sit()
    assert.equal(await g.page.locator('.tag', { hasText: 'Inconnu' }).count(), 0)
    await g.cmd(`traceroute ${camera}`)
  }),
])
await browser.close()
console.log('Missions 2 à 5 jouées de bout en bout.')

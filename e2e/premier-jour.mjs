// Joue la mission 1 dans un vrai navigateur, erreurs comprises. Usage : npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const out = 'e2e/out'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
await page.goto(pathToFileURL('dist/index.html').href)

const shot = (name) => page.screenshot({ path: `${out}/${name}.png` })
const cmd = async (text) => { await page.fill('#cmd', text); await page.press('#cmd', 'Enter') }
const sit = async () => { await page.getByRole('button', { name: 'Ton poste', exact: true }).click(); await page.locator('#cmd').waitFor({ timeout: 9000 }) }
const goal = (text) => page.locator('h1', { hasText: text }).waitFor({ timeout: 6000 })
const log = () => page.locator('.log').innerText()
const label = async (value) => { await page.fill('#ip', value); await page.press('#ip', 'Enter') }

await shot('0-chapitre')
await page.getByRole('button', { name: 'Commencer', exact: true }).click()
await page.getByRole('button', { name: 'Passer', exact: true }).click()
await goal('Tape ip a')
await shot('0-arrivee')
await page.mouse.click(300, 330)
await page.waitForTimeout(900)
await shot('0-marche')
await page.getByRole('button', { name: 'Imprimante', exact: true }).click()
await page.getByText('Étiquette, MAC').waitFor({ timeout: 9000 })
await shot('0-imprimante')
await sit()
await shot('1-depart')
await cmd('nano liste.txt')
await page.locator('textarea').fill('un')
await page.keyboard.press('Control+o')
await page.keyboard.press('Control+x')
await page.locator('textarea').waitFor({ state: 'detached' })
await cmd('echo bonjour > essai.txt && cat essai.txt | wc -w')
assert.match(await log(), /\n1\n/)
await cmd('ipconfig')
assert.match(await log(), /Sous Linux : ip a/)
await label('127.0.0.1')
await page.getByText('Regarde eth0').waitFor()
await page.getByRole('button', { name: /Indice/ }).click()
await page.getByRole('button', { name: /Indice/ }).click()
await cmd('ip a')
assert.equal(await page.locator('.marked').count(), 1)
await page.getByRole('button', { name: 'réseau', exact: true }).click()
await page.getByText('reliés entre eux').waitFor()
await shot('2-indice')
await label((await log()).match(/inet (192[\d.]+)\/24/)[1])

await goal('Clique sur les appareils')
await page.locator('.choice', { hasText: 'Caméra' }).click()
await page.getByRole('button', { name: 'Valider' }).click()
await page.getByText('sont différents des tiens').waitFor()
await page.locator('.choice', { hasText: 'Caméra' }).click()
await page.locator('.choice', { hasText: 'Imprimante' }).click()
await page.locator('.choice', { hasText: 'Serveur' }).click()
await shot('3-voisins')
await page.getByRole('button', { name: 'Valider' }).click()

await goal('Tape ip route')
await page.reload()
await goal('Tape ip route') // la partie survit au rechargement, les fichiers aussi
await sit()
await cmd('cat essai.txt')
assert.match(await log(), /bonjour/)
await cmd('ip route')
await label((await log()).match(/default via ([\d.]+)/)[1])

await goal('Envoie un ping')
await cmd('ping 10.0.0.9')
await page.getByText('Aucune réponse').waitFor({ timeout: 6000 })
const camera = (await page.locator('.tag', { hasText: 'Caméra' }).innerText()).match(/[\d.]+$/)[0]
await cmd(`ping ${camera}`)
await page.waitForTimeout(1500)
await shot('4-paquet')

await goal('Clique sur l’appareil')
await page.locator('.choice', { hasText: 'Switch' }).click()
await page.getByText('Il n’en fait pas sortir').waitFor()
await page.locator('.choice', { hasText: 'Router' }).click()
await goal('Mission réussie : +85 XP')
await page.getByRole('button', { name: 'Navigateur', exact: true }).click()
await page.getByRole('button', { name: 'Intranet' }).first().click()
await page.frameLocator('iframe').getByRole('link', { name: 'Annuaire' }).click()
await page.frameLocator('iframe').getByText('Capitainerie').waitFor()
await shot('5-navigateur')
await shot('5-bilan')
await page.getByRole('button', { name: /Rejouer/ }).click()
await goal('Tape ip a')
assert.equal(await page.locator('.xp').innerText(), '85 XP')
assert.ok(await page.locator('#cmd').isVisible()) // rejouer assis garde assis

for (const [name, width, height] of [['petit-ecran', 1024, 600], ['grand-ecran', 1920, 1080], ['telephone', 390, 844]]) {
  await page.setViewportSize({ width, height })
  await page.waitForTimeout(150)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} déborde`)
  await shot(`6-${name}`)
}
await page.setViewportSize({ width: 1024, height: 600 })
await page.getByRole('button', { name: 'Réglages' }).click()
await page.getByRole('button', { name: 'Très grand' }).click()
await page.keyboard.press('Escape')
await shot('7-grand-texte')
await page.setViewportSize({ width: 1280, height: 720 })
await page.getByRole('button', { name: 'Se lever' }).click()
await page.getByRole('button', { name: 'Serveur', exact: true }).click()
await page.locator('.d-host', { hasText: 'serveur' }).waitFor({ timeout: 9000 })
await cmd('sudo grep -c Failed /var/log/auth.log')
await shot('8-serveur')
assert.deepEqual(problems, [])
await browser.close()
console.log('Mission 1 jouée de bout en bout.')

// Joue l'opération d'attaque, puis la défense. Usage : npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
page.setDefaultTimeout(9000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
await page.goto(pathToFileURL('dist/index.html').href)

const web = page.frameLocator('iframe')
const shot = (name) => page.screenshot({ path: `e2e/out/porte-${name}.png` })
const goal = (text) => page.locator('.ticket h1', { hasText: text }).waitFor()
const spot = (name) => page.locator('.spot', { hasText: name }).click()
const visit = async (url) => { await page.getByLabel('Adresse').fill(url); await page.getByLabel('Adresse').press('Enter') }
const login = async (nom, code) => {
  await visit('amarre.quai9.lan')
  await web.getByLabel('Nom').fill(nom)
  await web.getByLabel('Code').fill(code)
  await web.getByRole('button', { name: 'Entrer' }).click()
}
const cmd = async (text) => { await page.fill('#cmd', text); await page.press('#cmd', 'Enter') }

await page.getByRole('button', { name: 'Passer', exact: true }).click()
await page.getByLabel('Mission').selectOption({ label: '7. Opération : ouvre la porte B' })
await page.getByRole('button', { name: 'Passer', exact: true }).click()
await spot('Serveur')
await page.getByText('Hors périmètre').waitFor()
await shot('1')
await spot('Ton poste')
await page.locator('.d-browser').waitFor()
await visit('amarre.quai9.lan')
await web.getByRole('heading', { name: 'Amarre 3' }).waitFor()
await shot('2')
await login("'", 'x')
await web.getByText('Requête envoyée').waitFor()
await page.getByText('Bruit : 14 / 100').waitFor()
await shot('3')
for (let i = 0; i < 12; i++) {
  await login('timo', String(i))
  await web.getByRole('heading', { name: /Refusé|Bloqué/ }).waitFor()
  if (await web.getByRole('heading', { name: 'Bloqué' }).count()) break
}
await page.getByText('Repéré !').waitFor()
await page.getByText(/Bruit : 0/).waitFor()
await shot('4')
await login("' OR 1=1 -- ", 'x')
await web.getByRole('heading', { name: 'Bonjour ines' }).waitFor()
assert.match(await page.getByLabel('Adresse').inputValue(), /portes\.php\?session=/)
await page.reload() // la partie et le disque du serveur survivent
await spot('Ton poste')
await login("' OR 1=1 -- ", 'x')
await web.getByRole('link', { name: 'Ouvrir la porte B' }).click()
await goal('affiche la ligne de ton entrée')
await shot('5')
await page.getByRole('button', { name: 'Se lever' }).click()
await spot('Serveur')
await cmd('cat /var/log/nginx/access.log')
await page.getByText('noyée').waitFor()
await shot('6')
await cmd('clear')
await cmd('grep 302 /var/log/nginx/access.log')
await goal('Corrige')
await shot('7')
await page.getByRole('button', { name: 'Rejouer l’attaque' }).click()
await page.getByText('n’a pas changé').waitFor()
await cmd('nano /var/www/amarre/connexion.php')
const area = page.locator('.d-editor textarea')
const source = await area.inputValue()
await shot('8')
await area.fill(source.replace(/\$req = .*/, () => '$req = $db->prepare("SELECT nom FROM agents WHERE nom = ? AND code = ?");\n$req->execute([$nom, $code]);'))
await area.press('Control+s')
await page.getByRole('button', { name: 'Rejouer l’attaque' }).click()
await goal('Trouve-la')
for (let i = 0; i < 3; i++) await page.locator('.actions button', { hasText: /Indice|Solution/ }).click()
await shot('9')
await cmd('rm /var/www/amarre/sauvegarde/agents.sql')
await page.getByRole('button', { name: 'Rejouer l’attaque' }).click()
await page.getByText('Mission réussie : +200 XP').waitFor()
await shot('a')
assert.deepEqual(problems, [])
await browser.close()
console.log('Opération jouée de bout en bout.')

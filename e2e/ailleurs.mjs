// Tape au mauvais ordinateur, comme un joueur resté assis à son poste : le jeu doit le dire. Usage : npm run build && node e2e/ailleurs.mjs
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
page.setDefaultTimeout(9000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
// Dernière question du niveau 3 ; le suivant se joue sur le PC de Nina.
const save = { mission: 'nouveaux-tickets', progress: { seed: 7, step: 3, hints: 0, spent: 0 }, best: {}, demos: ['nouveaux-tickets:0', 'disque-plein:0', 'matinee:0'] }
await page.addInitScript((s) => window !== top || localStorage.length || localStorage.setItem('quai-neuf:v1', s), JSON.stringify(save))
await page.goto(pathToFileURL('dist/index.html').href)

const type = async (cmd) => { await page.fill('#cmd', cmd); await page.press('#cmd', 'Enter') }
const seat = (id) => page.locator(`main[data-seat="${id}"]`).waitFor()
const error = page.locator('.ticket .error')

await page.locator('.spot', { hasText: 'Ton poste' }).click()
await seat('poste')
await page.getByRole('button', { name: 'Qu’est-ce que tu vois' }).click()
await page.getByRole('button', { name: 'Niveau suivant' }).click()
// La suite se joue ailleurs : on se retrouve debout, avec le bon ordinateur indiqué.
await page.locator('main:not([data-seat])').waitFor()
await page.getByRole('button', { name: 'Aller au PC de Nina' }).waitFor()

await page.locator('.spot', { hasText: 'Ton poste' }).click()
await seat('poste')
await type('df -h')
await page.waitForFunction(() => /Tu es à ton poste\. Cette étape se passe au PC de Nina\./.test(document.querySelector('.ticket .error')?.textContent ?? ''))
// Aussi là où l'on regarde : sous la commande, et dans le titre du terminal.
assert.match(await page.locator('.d-term .log').innerText(), /Tu es à ton poste\. Cette étape se passe au PC de Nina\./)
await page.locator('.d-win', { hasText: 'Terminal : Ton poste' }).waitFor()
await page.screenshot({ path: 'e2e/out/ailleurs.png' })
// Fenêtre étroite : le bouton du ticket est juste au-dessus de « Ton poste » une fois debout. Un double clic, ou Entrée en chemin, ne doit pas y ramener.
await page.setViewportSize({ width: 820, height: 900 })
await page.getByRole('button', { name: 'Aller au PC de Nina' }).dblclick()
await page.evaluate(() => document.activeElement.blur())
await page.keyboard.press('Enter')
await page.locator('main[data-seat]').waitFor()
await seat('pc-nina')
await type('df -h')
assert.equal(await error.count(), 0)
await page.locator('.d-win', { hasText: 'Terminal : PC de Nina' }).waitFor()
await page.fill('#cmd', 'find ~ -name « livraisons.csv »')
assert.equal(await page.inputValue('#cmd'), 'find ~ -name "livraisons.csv"')

// Un onglet resté ouvert pendant une mise en ligne propose de recharger ; un onglet à jour ne dit rien.
const html = readFileSync('dist/index.html')
let sent = new Date('2026-01-01T10:00:00Z')
const site = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html', 'last-modified': sent.toUTCString() }).end(html)).listen(0, '127.0.0.1')
await once(site, 'listening')
await page.goto(`http://127.0.0.1:${site.address().port}/`)
const fresh = page.getByRole('button', { name: 'Mettre à jour' })
const refocus = async () => { const asked = page.waitForResponse((r) => r.request().method() === 'HEAD'); await page.evaluate(() => dispatchEvent(new Event('focus'))); await asked }
await refocus()
assert.equal(await fresh.count(), 0)
sent = new Date('2026-01-01T11:00:00Z')
await refocus()
await page.setViewportSize({ width: 390, height: 844 })
await fresh.waitFor()
await page.screenshot({ path: 'e2e/out/nouvelle-version.png' })
await fresh.click()
await page.waitForFunction(() => new Date(document.lastModified).getTime() === Date.parse('2026-01-01T11:00:00Z'))
await refocus()
assert.equal(await fresh.count(), 0)
site.close()

assert.deepEqual(problems, [])
await browser.close()
console.log('Au mauvais ordinateur, ou sur une ancienne version, le jeu le dit.')

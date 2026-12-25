// Reprend à zéro un niveau commencé : depuis la carte, puis après une erreur sans retour. Usage : npm run build && node e2e/recommencer.mjs
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
// Par http, comme le vrai site : ouvert en file://, Chromium oublie parfois localStorage quand on recharge.
const site = createServer((_, res) => res.setHeader('content-type', 'text/html').end(readFileSync('dist/index.html'))).listen(0, '127.0.0.1')
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
page.setDefaultTimeout(9000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const save = { mission: 'droits', progress: { seed: 7, step: 0, hints: 0, spent: 0 }, best: { 'panne-generale': 100 }, demos: ['droits:0', 'droits:chapitre'] }
await page.addInitScript((s) => window !== top || localStorage.length || localStorage.setItem('quai-neuf:v1', s), JSON.stringify(save))
await page.goto(`http://127.0.0.1:${site.address().port}/`)

const type = async (cmd) => { await page.fill('#cmd', cmd); await page.press('#cmd', 'Enter') }
const progress = () => page.evaluate(() => JSON.parse(localStorage.getItem('quai-neuf:v1')).progress)
const again = page.getByRole('button', { name: 'Recommencer' })
const map = page.locator('header .here')
const sit = async () => { await page.getByRole('button', { name: 'Aller au serveur' }).click(); await page.locator('main[data-seat="serveur"]').waitFor() }

// Rien n'est commencé : rien à reprendre.
await map.click()
assert.equal(await again.count(), 0)
await page.getByRole('button', { name: 'Fermer' }).click()
// Une seule commande suffit, même après un rechargement : le fichier est effacé pour de bon.
await sit()
await type('sudo rm /srv/partage/salaires.csv')
await page.reload()
await map.click()
await again.click()
await page.screenshot({ path: 'e2e/out/recommencer.png' })
assert.equal((await progress()).seed, 7, 'un seul clic ne doit rien effacer')
await page.getByRole('button', { name: 'Tout reprendre à zéro ?' }).click()
await sit()
await type('ls -l /srv/partage/salaires.csv')
await page.locator('.log', { hasText: '-rw-r--r--' }).waitFor()
assert.notEqual((await progress()).seed, 7)

// À l'étape du chmod, effacer le fichier ferme la suite : la sortie est dans le ticket.
await page.fill('#found', 'rw-r--r--')
await page.press('#found', 'Enter')
await page.locator('.options button', { hasText: 'Lire' }).first().click()
await page.waitForFunction(() => JSON.parse(localStorage.getItem('quai-neuf:v1')).progress.step === 2)
await type('sudo rm /srv/partage/salaires.csv')
await page.locator('.ticket .error', { hasText: 'Recommence le niveau' }).waitFor()
await again.click()
await page.waitForFunction(() => JSON.parse(localStorage.getItem('quai-neuf:v1')).progress.step === 0)
assert.deepEqual(problems, [])
await browser.close()
site.close()
console.log('Un niveau commencé se reprend à zéro.')

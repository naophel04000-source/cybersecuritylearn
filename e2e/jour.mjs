// Joue les trois tâches du jour, revient au niveau laissé en plan, puis regarde les défenses. Usage : npm run build && node e2e/jour.mjs
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer as createHttp } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { MISSIONS } = await vite.ssrLoadModule('/src/missions/index.ts')
const browser = await chromium.launch()
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number)
const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
page.setDefaultTimeout(9000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
const day = new Date().toLocaleDateString('sv')
const picks = ['jour/programme-fige/2', 'jour/sans-adresse/2', 'jour/est-entre/4']
const passed = MISSIONS.slice(0, 45).map((m) => m.id)
const save = { mission: 'cable', progress: { seed: 7, step: 3, hints: 0, spent: 5 }, best: Object.fromEntries(passed.map((id) => [id, 10])), demos: ['cable:0'], daily: { day, picks, done: [], last: {}, xp: 0 } }
// En http, comme le vrai site : une page ouverte par file:// perd parfois sa sauvegarde quand on la recharge.
const site = createHttp((_, res) => res.setHeader('content-type', 'text/html').end(readFileSync('dist/index.html'))).listen(0)
await page.addInitScript((s) => window !== top || localStorage.length || localStorage.setItem('quai-neuf:v1', s), JSON.stringify(save))
await page.goto(`http://127.0.0.1:${site.address().port}/`)
const shot = (name) => page.screenshot({ path: `e2e/out/jour-${width}-${name}.png` })
const cmd = async (text) => { await page.fill('#cmd', text); await page.press('#cmd', 'Enter'); await page.waitForFunction(() => !document.querySelector('.d-term form[data-busy]')) }
const sit = () => page.getByRole('button', { name: /^Aller / }).click().then(() => page.locator('#cmd').waitFor())
const xp = async () => parseInt(await page.locator('.xp').innerText())

// Une trace sur le poste, pour vérifier qu'il est bien rendu comme on l'a laissé.
await page.locator('.spot', { hasText: 'Ton poste' }).dispatchEvent('click')
await cmd('echo gardé > trace.txt')
assert.equal(await xp(), 450)
await page.locator('.xp').click()
await page.locator('.l-day li').nth(2).waitFor()
await shot('1-taches')
await page.locator('.l-day button').first().click()
await sit()
await shot('2-tache')
await cmd('ps aux')
const pid = (await page.locator('.d-term').innerText()).match(/marc\s+(\d+)\s+98/)[1]
await cmd(`kill ${pid}`)
await page.getByText('Tâche réussie : +25 XP').waitFor()
await shot('3-reussie')
await page.getByRole('button', { name: 'Tâche suivante' }).click()
await page.getByRole('heading', { name: 'Fais-lui redemander' }).waitFor()
await page.getByRole('button', { name: /^Indice/ }).click()
if (!(await page.locator('#cmd').count())) await sit()
await cmd('sudo dhclient -v')
await page.getByText('Tâche réussie : +20 XP').waitFor()

// Au milieu d'une tâche, la page se recharge : on retrouve le niveau, pas la tâche.
await page.getByRole('button', { name: 'Tâche suivante' }).click()
await page.getByRole('heading', { name: 'Coupe son compte' }).waitFor()
await page.reload()
await page.getByRole('heading', { name: 'Retourne sur son PC' }).waitFor()
assert.equal(await xp(), 495)
await page.locator('.xp').click()
assert.equal(await page.locator('.l-day button:disabled').count(), 2)
await page.locator('.l-day button:enabled').click()
await sit()
await cmd('sudo passwd -l lea')
await page.getByRole('button', { name: 'Reprendre le niveau 8' }).click()
await page.getByRole('heading', { name: 'Retourne sur son PC' }).waitFor()
await page.locator('.spot', { hasText: 'Ton poste' }).dispatchEvent('click')
await cmd('cat trace.txt')
assert.match(await page.locator('.d-term').innerText(), /gardé/)
assert.equal(await xp(), 520)

await page.locator('.xp').click()
await page.getByRole('heading', { name: 'Tout est déchargé' }).waitFor()
await page.getByRole('button', { name: 'Défenses' }).click()
await page.waitForTimeout(1600)
assert.equal(await page.locator('.lane').count(), 7)
assert.ok(await page.locator('.levels').evaluate((e) => e.scrollWidth <= e.clientWidth), 'le tableau déborde')
await shot('4-defenses')
await page.locator('.lane button', { hasText: 'Boîtier repéré' }).click()
await page.getByText('Démonstration : L’intrus').waitFor()
assert.deepEqual(problems, [])
await browser.close()
await vite.close()
site.close()
console.log('Tâches du jour et défenses : tout est bon.')

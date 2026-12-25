// Copie, efface et reprend une partie ; écoute les sons ; joue au clavier, puis au téléphone clavier ouvert. Usage : npm run build && node e2e/reglages.mjs
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer as createHttp } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' })
const { MISSIONS } = await vite.ssrLoadModule('/src/missions/index.ts')
const site = createHttp((_, res) => res.setHeader('content-type', 'text/html').end(readFileSync('dist/index.html'))).listen(0)
const url = `http://127.0.0.1:${site.address().port}/`
const browser = await chromium.launch()
const problems = []

async function open(save, options) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, ...options })).newPage()
  page.setDefaultTimeout(9000)
  page.on('pageerror', (e) => problems.push(e.message))
  await page.addInitScript((s) => {
    if (window !== top) return
    if (!localStorage.length) localStorage.setItem('quai-neuf:v1', s)
    window.notes = 0
    const { createOscillator } = AudioContext.prototype
    Object.getPrototypeOf(AudioContext.prototype).createOscillator = function () { window.notes++; return createOscillator.call(this) }
  }, JSON.stringify(save))
  await page.goto(url)
  return page
}
const focused = (page) => page.evaluate(() => document.activeElement.id || document.activeElement.getAttribute('aria-label') || document.activeElement.textContent)
const tab = (page, name) => page.locator('.l-tabs').getByRole('button', { name }).click()

// Il manque quelques XP pour changer de grade, et une étape au niveau en cours.
const cable = MISSIONS.find((m) => m.id === 'cable')
const best = {}
for (const m of MISSIONS) if (m.id !== 'cable' && Object.values(best).reduce((a, b) => a + b, m.xp) < 1200) best[m.id] = m.xp
const count = Object.keys(best).length
const total = Object.values(best).reduce((a, b) => a + b)
const save = { mission: 'cable', progress: { seed: 7, step: cable.steps.length - 1, hints: 0, spent: 0 }, best, demos: ['cable:0'], pins: { cards: [], links: {} } }

const page = await open(save)
await page.getByRole('button', { name: 'Réglages' }).click()
assert.equal(await page.locator('.s-set [aria-pressed="true"]').count(), 2)
await page.getByRole('button', { name: 'Très grand' }).click()
assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '20.8px')
await page.getByRole('button', { name: 'Normal' }).click()

// La copie part en fichier, la partie s'efface, la copie la ramène.
const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Télécharger une copie' }).click()])
assert.match(file.suggestedFilename(), /^quai-neuf-\d{4}-\d\d-\d\d\.json$/)
await file.saveAs('e2e/out/copie.json')
await page.getByRole('button', { name: 'Repartir de zéro' }).click()
await page.getByText(`Tu perdrais ${count} niveaux réussis`).waitFor()
await page.getByRole('button', { name: 'Tout effacer' }).click()
await page.getByRole('heading', { name: 'Le support' }).waitFor()
assert.match(await page.locator('.xp').innerText(), /^0 XP/)
await page.getByRole('button', { name: 'Réglages' }).click()
writeFileSync('e2e/out/faux.json', '{"jeu":"autre"}')
await page.setInputFiles('input[type=file]', 'e2e/out/faux.json')
await page.getByText('Ce fichier n’est pas une copie').waitFor()
await page.setInputFiles('input[type=file]', 'e2e/out/copie.json')
await page.getByText(`${count} niveaux réussis`).waitFor()
await page.screenshot({ path: 'e2e/out/reglages-1-reprendre.png' })
await page.getByRole('button', { name: 'Reprendre cette copie' }).click()
await page.locator('.here', { hasText: cable.title }).waitFor()
assert.equal(parseInt(await page.locator('.xp').innerText()), total)

// Le carnet retrouve une notion sans son accent.
await page.locator('.here').click()
await tab(page, 'Carnet')
await page.getByRole('searchbox').fill('RESEAU')
assert.ok(await page.locator('.n-book dt').count())
await page.getByRole('searchbox').fill('zzz')
await page.getByText('Rien sur ce mot').waitFor()
await page.keyboard.press('Escape')
assert.match(await focused(page), /^Niveau/, 'le clavier revient au bouton qui a ouvert le tableau')

// Le dernier geste du niveau : un son, un nouveau grade.
const last = cable.steps.at(-1)
const before = await page.evaluate(() => window.notes)
await page.locator('.options button').nth(last.options.indexOf(last.solution(cable.build(7, cable.steps.length - 1)).value)).click()
await page.getByText('Nouveau grade : Technicien').waitFor()
assert.ok((await page.evaluate(() => window.notes)) >= before + 6, 'réussir un niveau s’entend')
await page.screenshot({ path: 'e2e/out/reglages-2-grade.png' })

// Coupés, les sons le restent après un rechargement.
await page.getByRole('button', { name: 'Réglages' }).click()
await page.getByRole('button', { name: 'Coupés' }).click()
await page.reload()
await page.getByRole('button', { name: 'Rejouer ce niveau' }).click()
await page.getByRole('button', { name: /^Aller au PC/ }).click()
await page.locator('#cmd').waitFor()
assert.equal(await page.evaluate(() => window.notes), 0)

// Ctrl+C sort de la question du mot de passe.
await page.fill('#cmd', 'passwd')
await page.press('#cmd', 'Enter')
await page.getByText('New password:').waitFor()
await page.press('#cmd', 'Control+c')
assert.match(await page.locator('.d-term form label').innerText(), /\$ $/)

// Un second onglet : les XP gagnés dans l'un comptent dans l'autre.
const other = await page.context().newPage()
await other.goto(url)
await other.evaluate(() => { const s = JSON.parse(localStorage.getItem('quai-neuf:v1')); s.best.garde = 100; localStorage.setItem('quai-neuf:v1', JSON.stringify(s)) })
await page.waitForFunction((xp) => parseInt(document.querySelector('.xp').innerText) === xp, total + cable.xp + 100)

// Téléphone, clavier ouvert : la consigne, le terminal et les touches qui manquent.
const phone = await open(save, { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true })
await phone.locator('.edge').tap()
await phone.locator('#cmd').waitFor()
await phone.setViewportSize({ width: 390, height: 430 })
await phone.locator('[data-short] .d-keys').waitFor()
assert.ok(!(await phone.locator('header').isVisible()))
assert.ok((await phone.locator('.log').boundingBox()).height > 150, 'le terminal garde sa place')
await phone.fill('#cmd', 'ls ')
await phone.getByRole('button', { name: '| : taper ce signe' }).tap()
assert.equal(await phone.inputValue('#cmd'), 'ls |')
await phone.getByRole('button', { name: /^\^C/ }).tap()
assert.equal(await phone.inputValue('#cmd'), '')
await phone.getByRole('button', { name: /^↑/ }).tap()
await phone.fill('#cmd', 'cat no')
await phone.getByRole('button', { name: /^Tab/ }).tap()
assert.match(await phone.inputValue('#cmd'), /^cat no/)
await phone.screenshot({ path: 'e2e/out/reglages-3-clavier.png' })

assert.deepEqual(problems, [])
await browser.close()
await vite.close()
site.close()
console.log('Copie, sons, clavier et téléphone : tout marche.')

// Regarde chaque démonstration jusqu'au bout, comme un joueur. Usage : npm run build && npm run e2e
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const browser = await chromium.launch()
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number)
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { MISSIONS } = await vite.ssrLoadModule('/src/missions/index.ts')
await vite.close()
const only = process.argv.slice(2)
const IDS = MISSIONS.map((m) => m.id)
const queue = MISSIONS.filter((m) => !only.length || only.includes(m.id)).flatMap((m) => m.demos.map((d) => [m.id, d.step]))

async function watch(mission, step = 0) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  page.setDefaultTimeout(9000)
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
  await page.addInitScript(([id, step, ids]) => window !== top || localStorage.length || localStorage.setItem('quai-neuf:v1', JSON.stringify({ mission: id, progress: { seed: 7, step, hints: 0, spent: 0 }, best: Object.fromEntries(ids.map((i) => [i, 1])) })), [mission, step, IDS])
  await page.goto(pathToFileURL('dist/index.html').href)
  if (step) await page.getByRole('button', { name: 'Voir la démo' }).click()
  const demo = page.locator('.demo')
  const main = demo.locator('.actions .main')
  let beats = 0
  for (;;) {
    // Le premier clic finit la frappe ; sans commande, il n'y a rien à finir.
    if (await demo.getAttribute('data-typing')) await main.click()
    await page.waitForTimeout(350)
    // Rien ne dépasse du bandeau.
    assert.ok(await demo.locator('.ticket').evaluate((e) => e.scrollHeight <= e.clientHeight + 1), `${mission} ${step} geste ${beats + 1} : le bandeau déborde`)
    await page.screenshot({ path: `e2e/out/demo-${mission}-${step}-${++beats}.png` })
    const last = await main.innerText() === 'À moi de jouer'
    await main.click()
    if (last) break
  }
  await demo.waitFor({ state: 'detached' })
  // Vue une fois, elle est notée dans la sauvegarde, mais reste à portée de main.
  await page.waitForFunction((key) => JSON.parse(localStorage['quai-neuf:v1']).demos.includes(key), `${mission}:${step}`)
  await page.getByRole('button', { name: 'Revoir la démo' }).waitFor()
  assert.deepEqual(problems, [])
  await page.context().close()
}

const count = queue.length
await Promise.all(Array.from({ length: 5 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) await watch(...next)
}))
await browser.close()
console.log(`${count} démonstrations regardées jusqu’au bout.`)

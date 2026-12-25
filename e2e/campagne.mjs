// Une seule partie, du premier niveau au dernier, avec « Niveau suivant », et la page rechargée au milieu de chacun. Usage : npm run build && node e2e/campagne.mjs [premier] [dernier]
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer as createHttp } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' })
const { MISSIONS } = await vite.ssrLoadModule('/src/missions/index.ts')
const { boot } = await vite.ssrLoadModule('/src/missions/demo.ts')
const { shell } = await vite.ssrLoadModule('/src/engine/shell/index.ts')
const { ADMIN } = await vite.ssrLoadModule('/src/engine/shell/disk.ts')
const [from = 1, to = MISSIONS.length] = process.argv.slice(2).map(Number)
/** Ces formats libres ont leur propre test : on les passe ici. */
const OWN = ['enquete-mail', 'porte-b']
const plain = (t) => t.replace(/`\.$/, '`').replace(/[`[\]]/g, '').replace(/\s+/g, ' ').trim()

// Par http, comme le vrai site : ouvert en file://, Chromium oublie parfois localStorage quand on recharge.
const site = createHttp((_, res) => res.setHeader('content-type', 'text/html').end(readFileSync('dist/index.html'))).listen(0, '127.0.0.1')
const browser = await chromium.launch()
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage()
page.setDefaultTimeout(6000)
const problems = []
page.on('pageerror', (e) => problems.push(e.message))
page.on('console', (c) => c.type() === 'error' && problems.push(c.text()))
await page.goto(`http://127.0.0.1:${site.address().port}/`)
const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('quai-neuf:v1')))
/** Reprend la partie ailleurs dans la campagne. */
const jump = async (i) => {
  await page.locator('main header').first().waitFor({ state: 'attached' })
  await page.waitForTimeout(200)
  await page.evaluate(([mission, best]) => localStorage.setItem('quai-neuf:v1', JSON.stringify({ mission, best })), [MISSIONS[i].id, Object.fromEntries(MISSIONS.slice(0, i).map((m) => [m.id, m.xp]))])
  await page.reload()
}
if (from > 1) await jump(from - 1)

const until = async (goal) => page.waitForFunction((goal) => document.querySelector('.ticket h1')?.textContent.replace(/\s+/g, ' ').trim() === goal, plain(goal))
const sit = async (id) => {
  const go = page.getByRole('button', { name: id === 'poste' ? 'Aller à ton poste' : id === 'serveur' ? 'Aller au serveur' : /^Aller au PC / })
  if (!(await go.count())) return
  await go.click()
  await page.locator(`main[data-seat="${id}"]`).waitFor()
}
const stand = async () => {
  const up = page.getByRole('button', { name: 'Se lever' })
  if (await up.count()) await up.click()
}
const type = async (cmd) => {
  await page.locator('#cmd').fill(cmd)
  await page.locator('#cmd').press('Enter')
  await page.waitForFunction(() => !document.querySelector('.d-term form[data-busy]'))
}

let index = from - 1
const t0 = Date.now()
for (; index < to; index++) {
  const m = MISSIONS[index]
  if (OWN.includes(m.id)) { await jump(index + 1); continue }
  const at = (i) => `niveau ${index + 1} (${m.id}), étape ${i + 1}`
  // Nouveau chapitre, puis démonstration : on les voit passer, puis on joue.
  const start = page.getByRole('button', { name: 'Commencer' })
  const skip = page.getByRole('button', { name: 'Passer' })
  await start.or(skip).first().waitFor().catch(() => { throw new Error(`${at(0)} : pas de démonstration`) })
  if (await start.count()) await start.click()
  await skip.click()
  const { progress: { seed, step } } = await saved()
  assert.equal(step, 0, at(0))
  const hosts = {}
  const reloadAt = Math.floor(m.steps.length / 2)
  for (const [i, s] of m.steps.entries()) try {
    const w = m.build(seed, i)
    boot(m, w, hosts)
    if (m.server) w.net.server = hosts.serveur
    const seat = s.seat ?? 'poste'
    const twin = hosts[seat]
    await until(s.goal)
    if (i === reloadAt) {
      // Une connexion ssh ne survit pas à la fermeture de la page : le joueur la rouvre.
      const far = shell.current(twin) !== twin
      await page.reload()
      await until(s.goal)
      if (far) {
        shell.execute(twin, w.net, 'exit')
        await sit(seat)
        for (const line of [`ssh admin@serveur.quai9.lan`, ADMIN]) if (shell.current(twin) === twin) { await type(line); shell.execute(twin, w.net, line) }
      }
    }
    if (s.expects !== 'look') await sit(seat)
    for (const move of s.solve?.(w) ?? []) {
      if (typeof move === 'string') { shell.execute(twin, w.net, move); await type(move); continue }
      shell.writeFile(twin, move.path, move.edit(shell.readFile(twin, move.path) ?? ''))
      const area = page.locator(`textarea[aria-label="${move.path}"]`)
      await area.fill(move.edit(await area.inputValue()))
      await area.press('Control+s')
      if (await area.count()) await area.press('Control+x')
    }
    const answer = s.solution?.(w)
    const name = (id) => w.net.devices.find((d) => d.id === id)?.name ?? 'Switch'
    if (answer?.kind === 'text') { await page.locator('#found').fill(answer.value); await page.locator('#found').press('Enter') }
    else if (answer?.kind === 'label') { await page.locator('#ip').fill(answer.value); await page.locator('#ip').press('Enter') }
    else if (answer?.kind === 'ping') await type(`ping ${answer.to}`)
    else if (answer?.kind === 'port') await type(`nc -zv ${answer.to} ${answer.port}`)
    else if (answer?.kind === 'look') { await stand(); await page.locator('.spot', { hasText: name(s.visit) }).dispatchEvent('click') }
    else if (answer?.kind === 'select') {
      if (s.mark === 'neighbours') await type('ip neigh')
      for (const id of answer.devices) await page.locator('.tag.choice', { hasText: name(id) }).click()
      if (!s.single) await page.getByRole('button', { name: 'Valider' }).click()
    } else if (answer?.kind === 'choice') {
      if (s.mark === 'neighbours') await type('ip neigh')
      await page.locator('.options button').nth(s.options.indexOf(answer.value)).click()
    } else if (answer?.kind === 'disk') await page.locator('.actions .main').click()
  } catch (e) {
    await page.screenshot({ path: `e2e/out/campagne-${index + 1}.png` })
    throw new Error(`${at(i)} : ${e.message}\nTicket : ${await page.locator('.ticket').innerText().catch(() => '')}`)
  }
  await page.locator('h1', { hasText: 'réussi' }).waitFor()
  if (process.env.LOG) console.log(index + 1, m.id, `${((Date.now() - t0) / 1000).toFixed(1)} s`)
  const won = (await saved()).best[m.id]
  assert.equal(won, m.xp, `${m.id} : ${won} XP`)
  // Recharger sur le bilan le garde à l'écran.
  if (index % 5 === 0) { await page.reload(); await page.locator('h1', { hasText: 'réussi' }).waitFor() }
  assert.deepEqual(problems, [], m.id)
  if (index + 1 < to) await page.getByRole('button', { name: 'Niveau suivant' }).click()
}
await browser.close()
await vite.close()
console.log(`Niveaux ${from} à ${to} enchaînés dans une même partie.`)
process.exit(0)

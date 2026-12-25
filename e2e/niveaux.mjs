// Joue chaque niveau écrit avec `solve` dans un vrai navigateur, à partir de sa propre solution. Usage : npm run build && node e2e/niveaux.mjs [id…]
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('e2e/out', { recursive: true })
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const { MISSIONS } = await vite.ssrLoadModule('/src/missions/index.ts')
const { boot } = await vite.ssrLoadModule('/src/missions/demo.ts')
const { shell } = await vite.ssrLoadModule('/src/engine/shell/index.ts')
const only = process.argv.slice(2)
const [width, height] = (process.env.SIZE ?? '1280x720').split('x').map(Number)
const todo = MISSIONS.filter((m) => (only.length ? only.includes(m.id) : m.steps.some((s) => s.solve || s.expects === 'run') || m.demos?.length === 0 || m.steps.every((s) => ['text', 'choice'].includes(s.expects))))
const SEED = 7
const browser = await chromium.launch()
// Hors d'une commande, les crochets marquent un mot du glossaire ; dedans, ils s'affichent.
const plain = (t) => t.replace(/`\.$/, '`').split('`').map((part, i) => (i % 2 ? part : part.replace(/[[\]]/g, ''))).join('').replace(/\s+/g, ' ').trim()

async function play(m) {
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage()
  page.setDefaultTimeout(9000)
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  page.on('console', (c) => c.type() === 'error' && problems.push(c.text()))
  const save = { mission: m.id, progress: { seed: SEED, step: 0, hints: 0, spent: 0 }, best: Object.fromEntries(MISSIONS.map((o) => [o.id, 1])), demos: MISSIONS.flatMap((o) => (o.demos ?? []).map((d) => `${o.id}:${d.step}`)) }
  await page.addInitScript((s) => window !== top || localStorage.length || localStorage.setItem('quai-neuf:v1', s), JSON.stringify(save))
  await page.goto(pathToFileURL('dist/index.html').href)
  const hosts = {}
  // Le bouton du ticket mène au bon ordinateur ; il n'est pas là quand on y est déjà, même par ssh.
  const sit = async (id) => {
    const go = page.getByRole('button', { name: id === 'poste' ? 'Aller à ton poste' : id === 'serveur' ? 'Aller au serveur' : /^Aller au PC / })
    if (!(await go.count())) return
    await go.click()
    await page.locator(`main[data-seat="${id}"]`).waitFor()
  }
  for (const [i, step] of m.steps.entries()) {
    const w = m.build(SEED, i)
    boot(m, w, hosts)
    if (m.server) w.net.server = hosts.serveur
    await page.waitForFunction((goal) => document.querySelector('.ticket h1')?.textContent.replace(/\s+/g, ' ').trim() === goal, plain(step.goal))
    if (step.expects !== 'look') await sit(step.seat ?? 'poste')
    const ticket = page.locator('.ticket')
    assert.ok(await ticket.evaluate((e) => [e, ...e.children].every((c) => c.scrollWidth <= c.clientWidth + 1) && (innerWidth < 860 || e.scrollHeight <= e.clientHeight + 1)), `${m.id} étape ${i + 1} : le ticket déborde`)
    await page.screenshot({ path: `e2e/out/niveau-${m.id}-${i + 1}.png` })
    // Les mêmes gestes, joués aussi ici : les réponses dépendent parfois de ce qui vient d'être changé.
    const twin = hosts[step.seat ?? 'poste']
    for (const move of step.solve?.(w) ?? []) {
      if (typeof move === 'string') shell.execute(twin, w.net, move)
      else shell.writeFile(twin, move.path, move.edit(shell.readFile(twin, move.path) ?? ''))
      if (typeof move === 'string') {
        await page.locator('#cmd').fill(move)
        await page.locator('#cmd').press('Enter')
        await page.waitForFunction(() => !document.querySelector('.d-term form[data-busy]'))
      } else {
        const area = page.locator(`textarea[aria-label="${move.path}"]`)
        await area.fill(move.edit(await area.inputValue()))
        await area.press('Control+s')
        if (await area.count()) await area.press('Control+x')
      }
    }
    if (step.expects === 'text') {
      await page.locator('#found').fill(step.solution(w).value)
      await page.locator('#found').press('Enter')
    } else if (step.expects === 'look') {
      const up = page.getByRole('button', { name: 'Se lever' })
      if (await up.count()) await up.click()
      // Au téléphone, l'appareil est parfois hors de l'écran : la vue suit ensuite le personnage.
      await page.locator('.spot', { hasText: w.net.devices.find((d) => d.id === step.visit)?.name ?? 'Switch' }).dispatchEvent('click')
    } else if (step.expects === 'choice') await page.locator('.options button').nth(step.options.indexOf(step.solution(w).value)).click()
    else if (step.expects === 'disk') await page.locator('.actions .main').click()
  }
  await page.locator('h1', { hasText: 'réussi' }).waitFor()
  await page.screenshot({ path: `e2e/out/niveau-${m.id}-fin.png` })
  assert.match(await page.locator('.ticket h1').innerText(), new RegExp(`\\+${m.xp} XP`), `${m.id} : la solution ne donne pas tous les XP`)
  assert.deepEqual(problems, [], m.id)
  await page.context().close()
}

const queue = [...todo]
let failed = 0
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let m = queue.shift(); m; m = queue.shift()) await play(m).catch((e) => { failed++; console.log(`✗ ${m.id} : ${e.message.split('\n').slice(0, 3).join(' ')}`) })
}))
await browser.close()
await vite.close()
console.log(`${todo.length - failed} niveaux joués sur ${todo.length}.`)
process.exit(failed ? 1 : 0)

import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { isClientPc } from './engine/network'
import { isDone, reward, start, submit, takeHint, type Answer, type Mission, type Progress, type Step } from './engine/mission'
import type { Response } from './engine/http'
import type { Machine } from './engine/machine'
import { shell } from './engine/shell'
import { CHAPTERS, chapterOf, MISSIONS } from './missions'
import { EXTRAS } from './missions/company'
import { boot } from './missions/demo'
import { draw, finish, TASKS, today, type Task } from './missions/quotidien'
import { noise } from './sites/amarre'
import { load, loadMachines, onNewer, onOther, store, storeMachines } from './save'
import { Defenses } from './ui/Defenses'
import { Demo } from './ui/Demo'
import { Hub, type Tab } from './ui/Hub'
import { guestsOf, Scene, spotStyle, TRIP_MS, type Trip } from './ui/Scene'
import { Board, type Pins } from './ui/desktop/Board'
import { Desktop, type Entry } from './ui/desktop/Desktop'
import { Icon } from './ui/desktop/icons'
import { grade, Levels } from './ui/Levels'
import { Notebook } from './ui/Notebook'
import { Settings, ZOOMS } from './ui/Settings'
import { mute, play as sound } from './ui/sound'
import { Today } from './ui/Today'
import { Ticket } from './ui/Ticket'
import { World } from './ui/World'

const newSeed = () => Math.floor(Math.random() * 1e9)

/** Ce qu'on lit en s'approchant d'un appareil qui n'est pas un ordinateur. */
const ABOUT: Record<string, string> = {
  imprimante: 'Elle attend des documents envoyés par le réseau.',
  switch: 'Il relie les appareils d’un même réseau.',
  router: 'Son état se lit dans ton navigateur : router.quai9.lan',
  camera: 'Elle filme le quai.',
  phare: 'De l’autre côté de l’eau : Internet.',
}

/** L'ordinateur où se joue une étape : le tien, sauf mention contraire. Une simple question se répond de n'importe où. */
const deskOf = (step?: Step) => step?.seat ?? (step && (step.solve || !['text', 'choice', 'case', 'disk'].includes(step.expects)) ? 'poste' : undefined)
/** Ces commandes visent une autre machine : on les lance justement d'ailleurs. */
const REMOTE = /^\s*(sudo\s+)?(ssh|scp|ssh-copy-id|nmap|nc|curl|ping|traceroute|dig|nslookup|ab|exit|help|man|clear)\b/

const NO_PINS: Pins = { cards: [], links: {} }
/** Le niveau en cours, mis de côté le temps d'une tâche du jour. */
type Parked = { progress: Progress; machines: Record<string, Machine>; pins: Pins; logs: Record<string, Entry[]> }

/** Réunit les scores de deux onglets. Rien de neuf : le même objet, pour ne rien réenregistrer. */
const merge = (mine: Record<string, number>, other: Record<string, number> = {}) =>
  Object.entries(other).some(([id, xp]) => xp > (mine[id] ?? 0)) ? Object.fromEntries([...new Set([...Object.keys(mine), ...Object.keys(other)])].map((id) => [id, Math.max(mine[id] ?? 0, other[id] ?? 0)])) : mine

/** `onRestart` : la partie gardée a été remplacée, tout se relit. */
export function App({ onRestart }: { onRestart: () => void }) {
  const [saved] = useState(load)
  const [index, setIndex] = useState(() => Math.max(0, MISSIONS.findIndex((m) => m.id === saved.mission)))
  const level = MISSIONS[index]!
  const [task, setTask] = useState<{ mission: Task; back: Parked } | null>(null)
  const mission = task?.mission ?? level
  const chapter = chapterOf(task?.mission.from ?? level.id)
  const { site } = chapter
  const [progress, setProgress] = useState<Progress>(() => (saved.progress ? { ...saved.progress, step: Math.min(saved.progress.step, level.steps.length) } : start(newSeed())))
  const [best, setBest] = useState<Record<string, number>>(saved.best ?? {})
  const machines = useRef<Record<string, Machine>>(null)
  machines.current ??= loadMachines(progress.seed)
  /** L'ordinateur où l'on est assis, et l'appareil qu'on regarde de près. */
  const [seat, setSeat] = useState<string | null>(null)
  /** Une version corrigée du jeu est en ligne ; cet onglet montre encore l'ancienne. */
  const [newer, setNewer] = useState(false)
  const [looking, setLooking] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [pins, setPins] = useState<Pins>(saved.pins ?? NO_PINS)
  const [watched, setWatched] = useState<string[]>(saved.demos ?? [])
  const [watching, setWatching] = useState(false)
  const [hub, setHub] = useState<Tab | null>(null)
  const [kept, setDaily] = useState(saved.daily)
  const daily = draw(kept, best, today())
  useEffect(() => { if (kept?.day !== daily.day) setDaily(daily) })
  const [zoom, setZoom] = useState(ZOOMS.includes(saved.zoom ?? 1) ? saved.zoom ?? 1 : 1)
  const [noisy, setNoisy] = useState(!saved.mute)
  /** Le grade gagné avec ce niveau. */
  const [promoted, setPromoted] = useState<string | null>(null)
  const [logs, setLogs] = useState<Record<string, Entry[]>>({})
  const [picked, setPicked] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [busy, setBusy] = useState(false)
  const timers = useRef<number[]>([])

  const world = useMemo(() => {
    const w = mission.build(progress.seed, progress.step)
    boot(mission, w, machines.current!, mission.server ? ['poste', 'serveur'] : ['poste'])
    if (mission.server) w.net.server = machines.current!.serveur
    return w
  }, [mission, progress.seed, progress.step])
  const step = mission.steps[progress.step]
  const done = isDone(mission, progress)

  /** La démonstration la plus proche de l'étape. Celle du début s'ouvre d'elle-même ; les autres laissent d'abord savourer la réussite. */
  const demo = done ? undefined : mission.demos?.findLast((d) => d.step <= progress.step)
  const demoKey = `${mission.id}:${demo?.step}`
  /** Un nouveau chapitre se découvre d'abord debout, dans son décor. */
  const introKey = `${mission.id}:chapitre`
  const arriving = chapter.missions[0]!.id === mission.id && !progress.step && !best[mission.id] && !watched.includes(introKey)
  const showing = !!demo && !arriving && (watching || (!task && progress.step === 0 && !watched.includes(demoKey)))

  // Une tâche du jour est courte : si la page se ferme, on retrouve le niveau mis de côté.
  useEffect(() => store({ mission: level.id, progress: task?.back.progress ?? progress, best, zoom, mute: !noisy, pins: task?.back.pins ?? pins, demos: watched, daily: kept }), [level, task, progress, best, zoom, noisy, pins, watched, kept])
  useEffect(() => mute(!noisy), [noisy])
  useEffect(() => onOther((other) => setBest((mine) => merge(mine, other.best))), [])
  useEffect(() => onNewer(() => setNewer(true)), [])
  useEffect(() => { document.title = `${mission.title} · Quai Neuf` }, [mission])
  useEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--zoom', `${zoom}`)
    /** Téléphone couché, ou clavier ouvert : `short` passe à la mise en page des écrans bas. */
    const fit = () => {
      const height = visualViewport ? visualViewport.height * visualViewport.scale : innerHeight
      root.style.setProperty('--h', `${height}px`)
      root.toggleAttribute('data-short', height < 30 * parseFloat(getComputedStyle(root).fontSize))
      // Le navigateur d'un iPhone fait glisser la page pour montrer le champ : elle est déjà à la bonne taille.
      if (scrollY) scrollTo(0, 0)
    }
    fit()
    const view = visualViewport ?? window
    view.addEventListener('resize', fit)
    return () => view.removeEventListener('resize', fit)
  }, [zoom])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  const keep = () => { if (!task) storeMachines(progress.seed, machines.current!) }
  useEffect(() => {
    addEventListener('pagehide', keep)
    return () => removeEventListener('pagehide', keep)
  })

  /** « à ton poste », « au serveur », « au PC de Nina ». */
  const at = (id: string) => (id === 'poste' ? 'à ton poste' : `au ${world.net.devices.find((d) => d.id === id)!.name.replace(/^S/, 's')}`.replace(/^au A/, 'à l’a'))

  function answer(a: Answer) {
    // Sans avoir affiché la table, une bonne réponse ne serait qu'un coup de chance.
    if (step?.mark === 'neighbours' && (a.kind === 'choice' || a.kind === 'select') && a.kind === step.expects && !logs.poste?.some((l) => l.mark === 'neighbours'))
      return refuse('Affiche d’abord ta table ARP dans le terminal.')
    const result = submit(mission, progress, world, a)
    keep()
    result.error ? refuse(result.error) : setError(null)
    setProgress(result.progress)
    if (result.progress.step === progress.step) return
    sound(isDone(mission, result.progress) ? 'win' : 'step')
    setPicked([])
    setTyped('')
    if (!isDone(mission, result.progress)) return document.getElementById('cmd')?.focus({ preventScroll: true })
    const won = reward(mission, result.progress)
    const then = { best: task ? best : merge(best, { [mission.id]: won }), daily: task ? finish(daily, task.mission.id, won) : daily }
    setBest(then.best)
    if (task) setDaily(then.daily)
    const rank = grade(MISSIONS, then.best, then.daily.xp).name
    if (rank === grade(MISSIONS, best, daily.xp).name) return
    setPromoted(rank)
    sound('horn')
  }
  function refuse(why: string) {
    setError(why)
    sound('wrong')
  }

  // Un ping dure trois secondes : sa réponse doit lire la partie du moment, pas celle du départ.
  const latest = useRef(answer)
  useEffect(() => { latest.current = answer })

  function use(id: string) {
    if (id !== 'poste' && id !== 'serveur' && !isClientPc(id)) {
      setLooking(id)
      return answer(step?.single && step.choices?.includes(id) ? { kind: 'select', devices: [id] } : { kind: 'look', device: id })
    }
    setLooking(null)
    const off = step?.off?.[id]
    setError(off ?? null)
    if (off) return
    setSeat(id)
    sound('sit')
  }

  /** Raccourci du ticket : se lever s'il le faut, puis marcher jusqu'au bon ordinateur, comme si on avait cliqué dessus. */
  function go() {
    flushSync(leave)
    document.querySelector<HTMLElement>('.spot[data-goto]')?.click()
  }

  function leave() {
    keep()
    setSeat(null)
    setEditing(null)
  }

  function onRun(cmd: string) {
    const machine = machines.current![seat!]!
    const add = (...lines: Entry[]) => setLogs((all) => ({ ...all, [machine.device]: [...(all[machine.device] ?? []), ...lines] }))
    // Un mot de passe tapé reste invisible, comme dans un vrai terminal.
    const secret = shell.secret(machine)
    const stopped = cmd.endsWith('^C')
    const prompt: Entry = { text: shell.prompt(machine) + (secret && !stopped ? '' : cmd), prompt: true }
    const out = shell.execute(machine, world.net, cmd)
    if (stopped) return add(prompt)
    keep()
    if (out.exit) {
      // « exit » tapé sur son propre poste : c'est peut-être justement le geste attendu.
      if (step?.expects === 'run') answer({ kind: 'run', cmd: cmd.trim(), lines: [], machine })
      return leave()
    }
    if (out.edit) setEditing(out.edit)
    if (out.clear) return setLogs((all) => ({ ...all, [machine.device]: out.lines }))
    const { ping, port, web, scan } = out
    const [here, desk] = [shell.current(machine).device, deskOf(step)]
    /** Au mauvais ordinateur, une bonne commande ne trouve rien : on le dit, sauf si elle sert à rejoindre le bon. */
    const astray = desk && seat !== desk && here !== desk && !secret && !shell.secret(machine) && !(desk !== 'poste' && REMOTE.test(cmd)) ? `Tu es ${at(here)}. Cette étape se passe ${at(desk)}.` : null
    const run: Answer = { kind: 'run', cmd: secret ? '' : cmd.trim(), lines: out.lines.map((l) => l.text), machine: shell.current(machine) }
    if (scan && step?.noisy) setError(world.net.devices.find((d) => d.id === 'serveur')!.nics[0]!.ip === scan ? null : 'Hors [périmètre] : cette machine n’est pas dans le contrat.')
    if (!ping) {
      add(prompt, ...out.lines)
      if (port) answer({ kind: 'port', ...port })
      if (web?.flag) answer({ kind: 'web', flag: web.flag })
      const shown = out.lines.map((l) => l.text)
      if (shown.some((l) => l.includes('"GET /')) && machine.device === step?.seat) answer({ kind: 'output', lines: shown })
      if (step?.expects === 'run' && submit(mission, progress, world, run).progress.step > progress.step) return answer(run)
      if (astray) {
        // Aussi dans le terminal : c'est là qu'on regarde quand une commande ne donne rien.
        add({ text: astray, tone: 'help' })
        return setError(astray)
      }
      if (step?.expects === 'run') answer(run)
      return
    }
    setBusy(true)
    setTrip({ id: Date.now(), path: ping.path, ok: ping.ok })
    const [first, ...rest] = out.lines
    add(prompt, ...(first ? [first] : []))
    const end = () => {
      setBusy(false)
      sound(ping.ok ? 'ping' : 'lost')
      latest.current(step?.expects === 'run' ? run : { kind: 'ping', to: ping.to, ok: ping.ok })
    }
    // Sortie filtrée (« ping … | grep ») : rien à égrener, mais le paquet voyage quand même.
    if (!rest.length) timers.current = [window.setTimeout(end, TRIP_MS)]
    else timers.current = rest.map((l, i) => window.setTimeout(() => { add(l); if (i === rest.length - 1) end() }, (TRIP_MS / rest.length) * (i + 1)))
  }

  /** Un fichier enregistré peut être la réponse attendue. */
  function onSave() {
    keep()
    if (step?.expects === 'run') answer({ kind: 'run', cmd: '', lines: [], machine: shell.current(machines.current![seat!]!) })
  }

  function onVisit({ ip, route, flag }: Response) {
    const { contacted } = machines.current![seat!]!
    if (ip && !contacted.includes(ip)) contacted.push(ip)
    if (route && !busy) setTrip({ id: Date.now(), path: route.path, ok: route.ok })
    if (world.net.server) keep()
    if (flag) answer({ kind: 'web', flag })
  }

  function pick(id: string) {
    setError(null)
    if (step?.single) return answer({ kind: 'select', devices: [id] })
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }

  /** Change de partie : un autre niveau, une tâche du jour, ou le niveau qu'on avait laissé. */
  function enter(next: Mission | Task, to: Parked = { progress: start(newSeed()), machines: {}, pins: NO_PINS, logs: {} }) {
    timers.current.forEach(clearTimeout)
    setProgress(to.progress)
    // shortcut: les fichiers créés repartent à zéro avec les nouvelles adresses, à garder quand une mission s'étalera sur plusieurs parties.
    machines.current = to.machines
    setHub(null)
    setLogs(to.logs)
    // On commence debout dans un nouveau lieu, pour le découvrir, et quand la suite se joue ailleurs : resté assis, on taperait au mauvais ordinateur.
    if (seat !== 'poste' || chapterOf('from' in next ? next.from : next.id).site !== site || (deskOf(next.steps[to.progress.step]) ?? 'poste') !== 'poste') setSeat(null)
    setLooking(null)
    setEditing(null)
    setPins(to.pins)
    setPicked([])
    setTyped('')
    setBusy(false)
    setTrip(null)
    setError(null)
    setPromoted(null)
  }

  function play(id: string) {
    setTask(null)
    const to = MISSIONS.findIndex((m) => m.id === id)
    setIndex(to)
    enter(MISSIONS[to]!)
  }

  function playTask(id: string) {
    keep()
    const next = TASKS.find((t) => t.id === id)!
    setTask({ mission: next, back: task?.back ?? { progress, machines: machines.current!, pins, logs } })
    enter(next)
  }

  function resume() {
    if (!task) return setHub(null)
    setTask(null)
    enter(level, task.back)
  }

  /** Depuis la carte : le niveau en cours se reprend, les autres commencent. */
  const open = (id: string) => (id === level.id && (task || !done) ? resume() : play(id))
  /** Le niveau en cours a avancé, coûté un indice ou reçu une commande : il y a de quoi le reprendre à zéro. */
  const own = task?.back.progress ?? progress
  const begun = !isDone(level, own) && (own.step > 0 || own.spent > 0 || own.hints > 0 || Object.values(task?.back.machines ?? machines.current).some((m) => m.history.length > 0))

  const total = Object.values(best).reduce((a, b) => a + b, daily.xp)
  const waiting = daily.picks.filter((id) => !daily.done.includes(id))

  /** Une adresse à trouver reste cachée tant que son étape n'est pas réussie. */
  const known = (id: string) => !!world.plan?.[id] || mission.steps.every((s, i) => s.target !== id || i < progress.step)
  const places = [...world.net.devices.map((d) => ({ id: d.id, name: d.name, ip: world.plan?.[d.id] ?? d.nics[0]!.ip })), { id: 'switch', name: 'Switch', ip: '' }, ...EXTRAS[site].filter((e) => !e.host).map(({ id, name }) => ({ id, name, ip: '' }))]

  /** Le premier niveau pas encore réussi après celui-ci, sinon le premier de tous. */
  const next = [...MISSIONS.slice(index + 1), ...MISSIONS.slice(0, index)].find((m) => !best[m.id])

  const machine = seat && (machines.current[seat] ??= boot(mission, world, machines.current, [seat])[seat]!)
  const desk = deskOf(step)
  /** Assis là où l'étape se joue, ou connecté dessus par ssh. */
  const there = !desk || seat === desk || (!!machine && shell.current(machine).device === desk)
  const away = step?.visit ? null : desk && !there ? desk : seat ? null : 'poste'
  /** L'ordinateur réglé à distance, par ssh. */
  const far = machine && shell.current(machine) !== machine ? shell.current(machine).device : null
  const guests = guestsOf(world.net)
  /** Reste affiché au bilan : on relit ses preuves avec la solution sous les yeux. */
  const file = mission.steps.find((s) => s.board)?.board
  const clues = file ? [...file.head.flatMap(([, parts]) => parts), ...file.body.flat()].flatMap((p) => (typeof p === 'string' ? [] : [p.id])) : []
  const seen = places.find((p) => p.id === looking)
  const sticker = world.net.devices.find((d) => d.id === looking)?.nics[0]?.mac

  const plan = (
      <Scene trip={trip} guests={guests} place={site} aim={step?.target ?? step?.choices?.[0]}>
        {places.map(({ id, name, ip }) => {
          const hot = far === id
          const style = spotStyle(site, id, hot)
          if (!style) return null
          const label = <><span>{name}</span>{ip && <b>{known(id) ? ip : '?'}</b>}</>
          if (step?.target === id)
            return (
              <form key={id} className="tag ask" style={style} onSubmit={(e) => { e.preventDefault(); answer({ kind: 'label', device: id, value: typed }) }}>
                <label htmlFor="ip">{name}</label>
                <span><input id="ip" value={typed} placeholder="Adresse IP" autoComplete="off" inputMode="decimal" onChange={(e) => { setTyped(e.target.value); setError(null) }} /><button type="submit">OK</button></span>
              </form>
            )
          if (step?.choices?.includes(id))
            return <button key={id} type="button" className="tag choice" style={style} disabled={busy} aria-pressed={step.single ? undefined : picked.includes(id)} onClick={() => pick(id)}>{label}</button>
          return <div key={id} className="tag" data-hot={hot || undefined} style={style}>{label}</div>
        })}
      </Scene>
  )

  return (
    <>
    <main data-seat={seat || undefined} inert={showing || !!hub} data-behind={showing || undefined}>
      <p className="sr" role="status">{!done && !arriving && !showing && `Étape ${progress.step + 1} sur ${mission.steps.length}. ${step!.goal.replace(/[`[\]]/g, '')}`}</p>
      <header>
        <strong>Quai Neuf</strong>
        {newer && <button type="button" className="newer" title="Une nouvelle version du jeu est en ligne. Ta partie est gardée." onClick={() => location.reload()}>Mettre à jour</button>}
        <button type="button" className="here" aria-haspopup="dialog" onClick={() => setHub(task ? 'jour' : 'niveaux')}><span>{task ? 'Tâche du jour' : `Niveau ${index + 1}`}</span> {mission.title}</button>
        <button type="button" className="xp" aria-haspopup="dialog" title="Tâches du jour" onClick={() => setHub('jour')}>{total} XP{waiting.length > 0 && <><span className="sr">. Tâches du jour : </span><b>{waiting.length}</b></>}</button>
        <button type="button" className="gear" aria-haspopup="dialog" aria-label="Réglages" title="Réglages" onClick={() => setHub('reglages')}><Icon name="settings" /></button>
      </header>

      <div className="view">
        <World key={site} place={site} devices={places} guests={guests} paused={!!seat || showing || !!hub} goto={done ? undefined : step?.visit ?? step?.seat ?? 'poste'} onUse={use} />
        {machine && (
          <Desktop
            key={`${progress.seed}${machine.device}`} machine={machine} shell={shell} net={world.net} plan={plan} busy={busy}
            entries={logs[machine.device] ?? []} mark={progress.hints >= 2 ? step?.mark : undefined}
            beside={step?.expects === 'web'} need={done ? undefined : step?.target || step?.choices ? 'plan' : step?.board ? 'board' : step?.expects === 'web' ? 'browser' : undefined} board={file && <Board file={file} pins={pins} locked={done} onChange={(next) => { setPins(next); setError(null) }} />} pinned={pins.cards.map((c) => c.key)}
            onPin={file && !done ? (key, title) => setPins((p) => (p.cards.some((c) => c.key === key) ? p : { ...p, cards: [...p.cards, { key, title }] })) : undefined}
            editing={editing} onSave={onSave} onEditClose={() => { setEditing(null); keep() }} onRun={onRun} onVisit={onVisit} onLeave={leave}
          />
        )}
      </div>

      {seen && !seat && (
        <section className="look" aria-label={seen.name}>
          <h2>{seen.name}</h2>
          <p>{ABOUT[seen.id] ?? EXTRAS[site].find((e) => e.id === seen.id)?.about ?? 'Personne ne sait qui a branché ça.'}</p>
          {EXTRAS[site].some((e) => e.id === seen.id) && seen.ip && <p>Adresse IP : <code>{seen.ip}</code></p>}
          {sticker && <p>Étiquette, MAC : <code>{sticker}</code></p>}
          <button type="button" onClick={() => setLooking(null)}>Fermer</button>
        </section>
      )}

      {arriving ? (
        <section className="ticket" aria-label="Nouveau chapitre">
          <div className="brief"><p className="say">Chapitre {CHAPTERS.indexOf(chapter) + 1}</p><h1>{chapter.title}</h1><p className="say">{chapter.intro}</p></div>
          <div className="reply"><div className="actions"><button type="button" className="main" autoFocus onClick={() => { sound('horn'); setWatched([...watched, introKey]) }}>Commencer</button></div></div>
        </section>
      ) : done ? (
        <section className="ticket" aria-label="Bilan">
          <div className="brief"><h1>{task ? 'Tâche réussie' : mission.boss ? 'Défi réussi' : 'Mission réussie'} : +{reward(mission, progress)} XP</h1>
          {promoted && <p className="medal">Nouveau grade : {promoted}</p>}
          {!task && !next && <p className="say"><b>Marc</b> Les {MISSIONS.length} niveaux sont réussis. L’entreprise tient debout grâce à toi.</p>}
          {task ? <p className="say">{waiting.length ? 'Tu t’en souviens. C’est comme ça qu’un geste reste.' : 'C’est tout pour aujourd’hui. Trois autres arrivent demain matin.'}</p> : <dl>{mission.recap.map((r) => <div key={r.term}><dt>{r.term}</dt><dd>{r.text}</dd></div>)}</dl>}
          </div>
          <div className="reply"><p className="say">À essayer sur {mission.lab ?? 'ta VM Ubuntu'} : <code>{mission.practice}</code></p>
          {task ? <div className="actions">{waiting[0] && <button type="button" className="main" onClick={() => playTask(waiting[0]!)}>Tâche suivante</button>}<button type="button" className={waiting[0] ? undefined : 'main'} onClick={resume}>Reprendre le niveau {index + 1}</button></div>
          : <div className="actions">{next && <button type="button" className="main" onClick={() => play(next.id)}>{next === MISSIONS[index + 1] ? 'Niveau suivant' : `Aller au niveau ${MISSIONS.indexOf(next) + 1}`}</button>}<button type="button" onClick={() => play(level.id)}>{file ? 'Refaire l’enquête' : mission.id === 'porte-b' ? 'Refaire l’opération' : 'Rejouer ce niveau'}</button><button type="button" onClick={() => setHub('niveaux')}>Carte des niveaux</button></div>}
        </div>
        </section>
      ) : (
        <Ticket key={`${mission.id}${progress.step}`} mission={mission} progress={progress} away={away && at(away)} onGo={go} noise={step?.noisy ? noise(world.net.server!, world.net.devices.find((d) => d.id === world.self)!.nics[0]!.ip) : undefined} table={step?.table?.(world)} error={error} canSubmit={step?.expects === 'disk' ? there && !!seat : step?.board ? clues.every((id) => pins.links[id]) : picked.length > 0} demo={demo && (task || watched.includes(demoKey) ? 'seen' : 'new')} onDemo={() => setWatching(true)} onHint={() => setProgress(takeHint(progress))} onAgain={() => play(level.id)} onSubmit={() => answer(step?.expects === 'disk' ? { kind: 'disk', server: world.net.server! } : step?.board ? { kind: 'case', links: pins.links } : { kind: 'select', devices: picked })} onChoose={(value) => answer({ kind: 'choice', value })} onAnswer={(value) => answer({ kind: 'text', value })} />
      )}
    </main>
    {hub && !showing && (
      <Hub tab={hub} onTab={setHub} all={MISSIONS} best={best} extra={daily.xp} onClose={() => setHub(null)}>
        {hub === 'niveaux' ? <Levels chapters={CHAPTERS} best={best} current={level.id} onPlay={open} onAgain={begun ? () => play(level.id) : undefined} />
          : hub === 'jour' ? <Today daily={daily} current={task?.mission.id} level={level.title} onPlay={playTask} onResume={resume} />
          : hub === 'defenses' ? <Defenses all={MISSIONS} best={best} onPlay={open} />
          : hub === 'carnet' ? <Notebook chapters={CHAPTERS} best={best} />
          : <Settings zoom={zoom} onZoom={setZoom} sound={noisy} onSound={(on) => { mute(!on); setNoisy(on); sound('step') }} best={best} onKeep={keep} onRestart={onRestart} />}
      </Hub>
    )}
    {showing && <Demo key={demoKey} demo={demo} place={site} title={mission.title} onEnd={() => { flushSync(() => { setWatching(false); if (!task && !watched.includes(demoKey)) setWatched([...watched, demoKey]) }); document.querySelector<HTMLElement>('#cmd, .ticket .main')?.focus({ preventScroll: true }) }} />}
    </>
  )
}

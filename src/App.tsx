import { useEffect, useMemo, useRef, useState } from 'react'
import { isDone, reward, start, submit, takeHint, type Answer, type Progress } from './engine/mission'
import { run } from './engine/terminal'
import { premierJour as mission } from './missions/premier-jour'
import { load, store } from './save'
import { H, Scene, SPOTS, TRIP_MS, W, type Trip } from './ui/Scene'
import { Terminal, type Entry } from './ui/Terminal'
import { Ticket } from './ui/Ticket'

const ZOOMS = [1, 1.15, 1.3]
const newSeed = () => Math.floor(Math.random() * 1e9)
const saved = load()

export function App() {
  const [progress, setProgress] = useState<Progress>(() => {
    const p = saved.progress
    return p && [p.seed, p.step, p.hints, p.spent].every(Number.isFinite) && p.step <= mission.steps.length ? p : start(newSeed())
  })
  const [best, setBest] = useState(saved.best ?? 0)
  const [zoom, setZoom] = useState(ZOOMS.includes(saved.zoom ?? 1) ? saved.zoom ?? 1 : 1)
  const [entries, setEntries] = useState<Entry[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [trip, setTrip] = useState<Trip | null>(null)
  const [busy, setBusy] = useState(false)
  const timers = useRef<number[]>([])

  const world = useMemo(() => mission.build(progress.seed), [progress.seed])
  const step = mission.steps[progress.step]
  const done = isDone(mission, progress)

  useEffect(() => store({ progress, best, zoom }), [progress, best, zoom])
  useEffect(() => {
    document.documentElement.style.fontSize = `${zoom * 100}%`
  }, [zoom])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  function answer(a: Answer) {
    const result = submit(mission, progress, world, a)
    setError(result.error)
    if (result.progress === progress) return
    setProgress(result.progress)
    setPicked([])
    setTyped('')
    if (isDone(mission, result.progress)) setBest(Math.max(best, reward(mission, result.progress)))
    else document.getElementById('cmd')?.focus({ preventScroll: true })
  }

  function onRun(cmd: string) {
    const out = run(world.net, world.self, cmd)
    if (out.clear) return setEntries([])
    const prompt: Entry = { text: `tech@quai9:~$ ${cmd}`, prompt: true }
    const { ping } = out
    if (!ping) return setEntries((e) => [...e, prompt, ...out.lines])
    setBusy(true)
    setTrip({ id: Date.now(), path: ping.path, ok: ping.ok })
    setEntries((e) => [...e, prompt, out.lines[0]!])
    timers.current = out.lines.slice(1).map((l, i, all) =>
      window.setTimeout(() => {
        setEntries((e) => [...e, l])
        if (i < all.length - 1) return
        setBusy(false)
        answer({ kind: 'ping', to: ping.to, ok: ping.ok })
      }, (TRIP_MS / all.length) * (i + 1)),
    )
  }

  function pick(id: string) {
    setError(null)
    if (step?.single) return answer({ kind: 'select', devices: [id] })
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  }

  function replay() {
    setProgress(start(newSeed()))
    setEntries([])
    setTrip(null)
    setError(null)
  }

  /** Une adresse à trouver reste cachée tant que son étape n'est pas réussie. */
  const known = (id: string) => mission.steps.every((s, i) => s.target !== id || i < progress.step)
  const places = [...world.net.devices.map((d) => ({ id: d.id, name: d.name, ip: d.nics[0]!.ip })), { id: 'switch', name: 'Switch', ip: '' }]

  return (
    <main>
      <Scene trip={trip}>
        {places.map(({ id, name, ip }) => {
          const [x, y] = SPOTS[id]!
          const style = { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }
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
          return <div key={id} className="tag" style={style}>{label}</div>
        })}
      </Scene>

      <header>
        <strong>Quai Neuf</strong>
        <span>{best} XP</span>
        <button type="button" aria-label="Changer la taille du texte" onClick={() => setZoom(ZOOMS[(ZOOMS.indexOf(zoom) + 1) % ZOOMS.length]!)}>Aa</button>
      </header>

      <div className="desk">
        <Terminal entries={entries} busy={busy} mark={progress.hints >= 2 ? step?.mark : undefined} onRun={onRun} />
        {done ? (
          <section className="ticket" aria-label="Bilan">
            <h1>Mission réussie : +{reward(mission, progress)} XP</h1>
            <dl>{mission.recap.map((r) => <div key={r.term}><dt>{r.term}</dt><dd>{r.text}</dd></div>)}</dl>
            <p className="say">À essayer sur ta VM Ubuntu : <code>{mission.practice}</code></p>
            <div className="actions"><button type="button" className="main" onClick={replay}>Rejouer avec d’autres adresses</button></div>
          </section>
        ) : (
          <Ticket key={progress.step} mission={mission} progress={progress} error={error} canSubmit={picked.length > 0} onHint={() => setProgress(takeHint(progress))} onSubmit={() => answer({ kind: 'select', devices: picked })} />
        )}
      </div>
    </main>
  )
}

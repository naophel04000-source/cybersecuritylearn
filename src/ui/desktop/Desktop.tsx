import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Response } from '../../engine/http'
import type { Machine, Shell } from '../../engine/machine'
import type { Network } from '../../engine/network'
import { Browser } from './Browser'
import './desktop.css'
import { Editor } from './Editor'
import { Files } from './Files'
import { Icon, type IconName } from './icons'
import { TerminalWindow, type Entry } from './TerminalWindow'
import { Wallpaper } from './Wallpaper'
import { fit, Window, type Rect, type Size } from './Window'

export type { Entry }

type Props = {
  machine: Machine
  shell: Shell
  net: Network
  entries: Entry[]
  mark?: string
  busy: boolean
  onRun: (cmd: string) => void
  plan: ReactNode
  editing: string | null
  onEditClose: () => void
  onVisit: (r: Response) => void
  onLeave: () => void
}
type Win = { id: string; rect: Rect; z: number; min?: boolean; max?: boolean; /** Déplacée par le joueur : l'écran qui change ne la range plus. */ moved?: boolean }

const APPS: [string, IconName, string][] = [
  ['terminal', 'terminal', 'Terminal'],
  ['browser', 'browser', 'Navigateur'],
  ['files', 'files', 'Fichiers'],
  ['plan', 'plan', 'Plan du réseau'],
]
const GAP = 12
/** Coin bas droit laissé libre pour le ticket de mission. */
const TICKET = { w: 400, h: 230 }

/** Place d'une fenêtre à l'ouverture, calculée depuis l'écran ; `n` décale les éditeurs. */
function place(id: string, { w: sw, h: sh }: Size, n = 0): Rect {
  const w = Math.max(sw, 860)
  const right = Math.max(TICKET.w + GAP, Math.round(w * 0.46))
  const left = w - right - GAP * 3
  if (id === 'terminal') return { x: GAP, y: GAP, w: left, h: sh - GAP * 2 }
  if (id === 'plan') return { x: left + GAP * 2, y: GAP, w: right, h: Math.min(sh - TICKET.h - GAP * 2, right * 0.55) }
  const free = w - TICKET.w - GAP * 2
  if (id === 'browser') return { x: 36, y: 32, w: Math.min(free - 24, 980), h: Math.min(sh - 48, 760) }
  const shift = id === 'files' ? 0 : 36 + (n % 4) * 28
  return { x: 64 + shift, y: 56 + shift, w: 440, h: 340 }
}

const front = (wins: Win[]) => wins.filter((w) => !w.min).sort((a, b) => b.z - a.z)[0]
const nameOf = (id: string) => APPS.find(([app]) => app === id)?.[2] ?? id.split('/').at(-1)!
const time = () => new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })

function Clock() {
  const [now, setNow] = useState(time)
  useEffect(() => {
    const timer = setInterval(() => setNow(time()), 5000)
    return () => clearInterval(timer)
  }, [])
  return <time>{now}</time>
}

export function Desktop({ machine, shell, net, entries, mark, busy, onRun, plan, editing, onEditClose, onVisit, onLeave }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const [screen, setScreen] = useState<Size>({ w: 0, h: 0 })
  const [wins, setWins] = useState<Win[]>([])
  const [asking, setAsking] = useState<string | null>(null)
  const dirty = useRef(new Set<string>())
  /** Fenêtre qui doit recevoir le clavier au prochain rendu. */
  const wanted = useRef<string | null>('terminal')

  useLayoutEffect(() => {
    const el = stage.current!
    const measure = () => {
      const now = { w: el.clientWidth, h: el.clientHeight }
      setScreen(now)
      setWins((all) => all.map((w) => (w.moved ? w : { ...w, rect: place(w.id, now) })))
    }
    const size = { w: el.clientWidth, h: el.clientHeight }
    setScreen(size)
    setWins([{ id: 'plan', rect: place('plan', size), z: 1 }, { id: 'terminal', rect: place('terminal', size), z: 2 }])
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const target = wanted.current && stage.current!.querySelector<HTMLElement>(`[data-win="${CSS.escape(wanted.current)}"] [data-focus]`)
    if (!target) return
    wanted.current = null
    target.focus({ preventScroll: true })
  })
  useEffect(() => {
    if (editing) open(`edit:${editing}`)
  }, [editing])

  const patch = (id: string, change: Partial<Win>) => setWins((all) => all.map((w) => (w.id === id ? { ...w, ...change } : w)))
  const raise = (id: string) =>
    setWins((all) => (front(all)?.id === id ? all : all.map((w) => (w.id === id ? { ...w, min: false, z: Math.max(...all.map((o) => o.z)) + 1 } : w))))
  function open(id: string) {
    wanted.current = id
    setWins((all) => (all.some((w) => w.id === id) ? all : [...all, { id, rect: place(id, screen, all.length), z: 0 }]))
    raise(id)
  }
  /** Le clavier passe à la fenêtre suivante au lieu de se perdre. */
  const handOver = (id: string) => { wanted.current = front(wins.filter((w) => w.id !== id))?.id ?? null }
  function minimise(id: string) {
    handOver(id)
    patch(id, { min: true })
  }
  function close(id: string, force = false) {
    if (dirty.current.has(id) && !force) return setAsking(id)
    dirty.current.delete(id)
    setAsking(null)
    handOver(id)
    setWins((all) => all.filter((w) => w.id !== id))
    if (id === `edit:${editing}`) onEditClose()
  }

  const single = screen.w < 860
  const top = front(wins)?.id
  const content = (id: string) => {
    if (id === 'terminal') return <TerminalWindow {...{ machine, shell, entries, mark, busy, onRun }} />
    if (id === 'browser') return <Browser net={net} device={machine.device} onVisit={onVisit} onFocus={() => raise(id)} />
    if (id === 'files') return <Files machine={machine} onOpen={(path) => open(`edit:${path}`)} />
    if (id === 'plan') return <div className="d-plan" data-focus tabIndex={-1}>{plan}</div>
    return <Editor machine={machine} shell={shell} path={id.slice(5)} asking={asking === id} onDirty={(d) => { d ? dirty.current.add(id) : dirty.current.delete(id); setAsking(null) }} onClose={() => close(id, true)} />
  }
  const editors = wins.filter((w) => w.id.startsWith('edit:')).map((w): [string, IconName, string] => [w.id, 'edit', nameOf(w.id)])

  return (
    <div className="desktop">
      <Wallpaper />
      <div className="d-stage" ref={stage}>
        {wins.map((w) => (
          <Window
            key={w.id} id={w.id} title={nameOf(w.id)} icon={APPS.find(([app]) => app === w.id)?.[1] ?? 'edit'}
            rect={fit(w.rect, screen)} screen={screen} z={w.z} top={top === w.id} single={single} full={single || !!w.max} hidden={!!w.min || (single && top !== w.id)}
            onRect={(rect) => patch(w.id, { rect, moved: true })} onRaise={() => raise(w.id)} onMin={() => minimise(w.id)} onMax={() => patch(w.id, { max: !w.max })} onClose={() => close(w.id)}
          >
            {content(w.id)}
          </Window>
        ))}
      </div>
      <div className="d-dock" role="toolbar" aria-label="Barre des tâches">
        {[...APPS, ...editors].map(([id, icon, name]) => (
          <button key={id} type="button" className="d-launch" data-app={id.split(':')[0]} data-open={wins.some((w) => w.id === id) || undefined} aria-pressed={top === id} aria-label={name} title={name} onClick={() => (top === id ? minimise(id) : open(id))}>
            <Icon name={icon} /><span>{name}</span>
          </button>
        ))}
        <p className="d-host">{machine.hostname}</p>
        <Clock />
        <button type="button" className="d-leave" onClick={onLeave}><Icon name="leave" /><span>Se lever</span></button>
      </div>
    </div>
  )
}

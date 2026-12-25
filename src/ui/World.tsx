import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import type { SiteId } from '../missions/company'
import { SITES, slot, type Point } from './places'
import { backdrop, Cabin, Network, percent, Place } from './Scene'
import { walker } from './walk'
import './World.css'

type Props = {
  place: SiteId
  devices: { id: string; name: string }[]
  guests: string[]
  paused: boolean
  goto?: string
  onUse: (device: string) => void
}

const KEYS: Record<string, 'left' | 'right' | 'up' | 'down'> = {
  arrowleft: 'left', q: 'left', arrowright: 'right', d: 'right', arrowup: 'up', z: 'up', arrowdown: 'down', s: 'down',
}

/** Angles en degrés, positifs vers l'avant : cuisse, genou, bras, coude (devant puis derrière), buste, tête. */
type Pose = number[]
const STAND: Pose = [3, 4, -4, 4, 5, 14, -4, 12, 0, 0]
const SIT: Pose = [64, 64, 58, 62, 52, 44, 60, 36, 4, 2]
const THIGH = 13.5
const SHIN = 14.5
const rad = Math.PI / 180

/** `reach` : hauteur des bras dans l'escalier, 0 sur sol plat. */
function stride(phase: number, reach: number): Pose {
  const s = Math.sin(phase)
  const c = Math.cos(phase)
  if (reach) return [32 + 32 * s, 42 + 32 * s, 32 - 32 * s, 42 - 32 * s, reach - 22 * s, 34, reach + 22 * s, 34, 9, -4]
  return [36 * s + 4, 14 + 48 * Math.max(0, c), 4 - 36 * s, 14 + 48 * Math.max(0, -c), -34 * s, 58, 34 * s, 58, 8, -4]
}
const footY = (thigh: number, knee: number) => THIGH * Math.cos(thigh * rad) + SHIN * Math.cos((thigh - knee) * rad)

const Leg = ({ cloth }: { cloth: string }) => (
  <g data-joint>
    <path d="M0 0V13.5" stroke={cloth} strokeWidth="8" />
    <g data-joint>
      <path d="M0 0V9" stroke={cloth} strokeWidth="6.5" />
      <path d="M-3.6 14.5V9.6H2.5C6 10.4 8 11.8 8 14.5Z" fill="#1d2342" stroke="none" />
    </g>
  </g>
)
const Arm = ({ cloth, skin }: { cloth: string; skin: string }) => (
  <g data-joint transform="translate(0 -17)">
    <path d="M0 0V9" stroke={cloth} strokeWidth="6" />
    <g data-joint>
      <path d="M0 0V7" stroke={cloth} strokeWidth="5.2" />
      <circle cy="10" r="2.9" fill={skin} stroke="none" />
    </g>
  </g>
)

/** Silhouette de profil, tournée vers la droite, origine à la hanche. L'ordre des `data-joint` est celui de `draw`. */
const body = (
  <g data-body fill="none" strokeLinecap="round" strokeLinejoin="round">
    <g data-joint><Arm cloth="#9c342f" skin="#8c4f31" /></g>
    <Leg cloth="#2b3466" />
    <Leg cloth="#3d4a86" />
    <g data-joint>
      <path d="M-6 1C-7.5 -7 -7.5 -14 -5 -18.5C-3 -21.5 4 -21.5 5.5 -18C7.5 -13 7 -6 6 1Z" fill="#c8483d" /><path d="M-6 0H6" stroke="#9c342f" strokeWidth="2.6" />
      <path d="M0 -20V-24" stroke="#8c4f31" strokeWidth="5" />
      <g data-joint>
        <path d="M-7 -13C-7 -22 8 -23 8.4 -14L10.4 -10.6L8.3 -9.6C8.4 -5 6 -2.6 2 -2.8C-4 -3 -7 -7 -7 -13Z" fill="#a8623e" />
        <path d="M-5.5 -4.5C-11 -8 -11.5 -20 -4 -23.5C1 -26.5 9.5 -25 9.6 -17.5C6.5 -16.2 3 -16.5 1 -17.6C1 -14.5 0 -12.6 -1.6 -11.6C-2.4 -8.4 -3.4 -6 -5.5 -4.5Z" fill="#33203a" />
        <circle cx="-.9" cy="-10.6" r="2" fill="#a8623e" /><ellipse cx="6" cy="-12.2" rx="1" ry="1.5" fill="#33203a" />
        <path d="M5 -6.4C6 -5.9 6.8 -5.9 7.6 -6.5" stroke="#6d3a26" strokeWidth="1" />
      </g>
      <Arm cloth="#d95a4b" skin="#a8623e" />
    </g>
  </g>
)

/** Ce que l'écran montre sous le plan : le quai en coupe et l'eau du port. */
const underground = (
  <g>
    <path d="M-2000 486C-900 474 -200 500 300 488S800 500 985 484V1400H-2000Z" fill="#241f3e" /><path d="M-2000 566C-900 584 -100 552 420 570S900 556 985 568V1400H-2000Z" fill="#1e1a35" />
    <path d="M-740 438v92M-530 438v92M-320 438v92M-110 438v92M110 438v92M330 438v92M540 438v92M750 438v92" stroke="#3b3459" strokeWidth="16" />
    <g fill="#312b4f"><path d="M150 516h34l8 12-10 12h-30l-10-12zM420 604h26l7 10-9 10h-24l-7-10zM720 520h22l7 9-8 10h-22l-6-10zM-140 540h40l8 14-12 12h-34l-10-13zM560 536h16l5 7-6 7h-15l-5-7z" /></g>
    <path d="M985 438V1400H963V438Z" fill="#453a63" /><path d="M958 430H992V446H958Z" fill="#6b5a83" /><path d="M986 462h9v34h-9zM986 520h9v34h-9z" fill="#1d2342" />
    <path d="M995 520H4000V1400H995Z" fill="#20406a" opacity=".7" />
    {[[1010, 474, 60], [1130, 492, 90], [1030, 512, 40], [1260, 470, 120], [1200, 540, 70]].map(([x, y, w]) => <path key={x} className="glint" d={`M${x} ${y}h${w}`} stroke="#7fa3c4" strokeWidth="3" opacity=".45" />)}
  </g>
)

export function World({ place, devices, guests, paused, goto, onUse }: Props) {
  const site = SITES[place]
  const [x0, y0, w0, h0] = site.box
  const { floor, route, distance, toward, between } = useMemo(() => walker(site), [site])
  const lift = site.shafts[0]![0] === site.shafts[0]![1]
  const root = useRef<HTMLDivElement>(null)
  const map = useRef<HTMLDivElement>(null)
  const person = useRef<SVGGElement>(null)
  const ring = useRef<SVGEllipseElement>(null)
  const cabin = useRef<SVGGElement>(null)
  const [near, setNear] = useState<string>()
  /** De quel côté, hors de l'écran, se trouve l'appareil à rejoindre. */
  const [off, setOff] = useState<'left' | 'right'>()
  const live = useRef({ devices, paused, goto, onUse })
  useEffect(() => { live.current = { devices, paused, goto, onUse } })
  const engine = useRef<{ go: (to: Point, device?: string) => void; play: () => void; pause: () => void }>(null)

  useEffect(() => {
    const el = root.current!
    const plan = map.current!
    const figure = person.current!
    const shadow = figure.firstElementChild!
    const rig = figure.querySelector<SVGGElement>('[data-body]')!
    const joints = [...figure.querySelectorAll<SVGGElement>('[data-joint]')]
    const bases = joints.map((j) => j.getAttribute('transform') ?? '')
    const calm = matchMedia('(prefers-reduced-motion: reduce)')

    let at: Point = site.start
    let path: Point[] = []
    let goal: string | undefined
    let wait = 0
    let seated = false
    let dir = -1
    let turn = -1
    let speed = 0
    let phase = 0
    let pose = STAND
    let scale = 1
    let camera = 0
    let follow = false
    let frame = 0
    let before = 0
    let held = ''
    let close: string | undefined
    let hiding: 'left' | 'right' | undefined

    const [left, , right] = site.view
    const span = right - left

    /** Le quai reste au-dessus du ticket ; sur un écran en hauteur, la vue suit le personnage. */
    function fit() {
      const { clientWidth: w, clientHeight: h } = el
      const reserve = h > w ? h * 0.5 : Math.min(245, h * 0.4)
      const height = 445 - site.view[1]
      const tall = (h - reserve) / height
      follow = w / span < tall * 0.5
      scale = follow ? Math.min(tall, 1.3) : Math.min(w / span, tall)
      const ground = h - reserve - (h - reserve - height * scale) * 0.25 - 445 * scale
      plan.style.width = `${w0 * scale}px`
      plan.style.top = `${ground + y0 * scale}px`
      camera = aim()
      look()
    }
    function aim() {
      const view = el.clientWidth / scale
      return view > span ? (left + right - view) / 2 : Math.min(right - view, Math.max(left, at.x - view / 2))
    }
    const look = () => { plan.style.transform = `translateX(${(x0 - camera) * scale}px)` }

    function draw(now: number) {
      const breath = calm.matches ? 0 : Math.sin(now / 900)
      const [a1, k1, a2, k2, b1, e1, b2, e2, lean, head] = pose as [number, number, number, number, number, number, number, number, number, number]
      const hip = -Math.max(footY(a1, k1), footY(a2, k2))
      const turns = [lean, b2 + breath, e2, a2, -k2, a1, -k1, lean, head + breath * 0.8, b1 - breath, e1]
      joints.forEach((j, i) => j.setAttribute('transform', `${i === 8 ? 'translate(0 -20)' : i === 2 || i === 10 ? 'translate(0 9)' : i === 4 || i === 6 ? 'translate(0 13.5)' : bases[i]} rotate(${i === 0 || i === 7 || i === 8 ? turns[i] : -turns[i]!})`))
      figure.setAttribute('transform', `translate(${at.x} ${at.y})`)
      shadow.setAttribute('visibility', between(at) ? 'hidden' : 'visible')
      cabin.current?.setAttribute('transform', `translate(0 ${Math.min(420, at.y)})`)
      rig.setAttribute('transform', `scale(${turn} 1) translate(0 ${hip + (seated ? 0 : breath * 0.25)})`)
    }

    function tick(now: number) {
      const still = calm.matches
      const dt = Math.min(0.05, (now - before) / 1000)
      before = now
      const via = between(at)
      const climbing = via === 'stairs'
      const walking = path.length && via !== 'lift'
      speed = path.length ? Math.min((climbing ? 200 : 260) * site.pace, speed + 1800 * dt) : 0
      let left = still ? Infinity : speed * dt
      if (walking) phase += left === Infinity ? 0 : (left / (climbing ? 58 : 84)) * 2 * Math.PI
      while (path.length && left > 0) {
        const next = path[0]!
        const length = Math.hypot(next.x - at.x, next.y - at.y)
        if (Math.abs(next.x - at.x) > 0.5) dir = Math.sign(next.x - at.x)
        at = length <= left ? next : { x: at.x + ((next.x - at.x) * left) / length, y: at.y + ((next.y - at.y) * left) / length }
        if (length <= left) path.shift()
        left -= length
      }
      if (goal && !path.length) {
        dir = site.places[slot(goal)]!.stand.dir
        if (goal === 'poste' && !seated) { seated = true; wait = 0.4 }
        wait -= dt
        if (wait <= 0 || still) {
          const used = goal
          goal = undefined
          live.current.onUse(used)
        }
      }
      const reach = climbing ? (dir < 0 ? 62 : 24) : 0
      const target = walking ? stride(phase, reach) : seated ? SIT : climbing ? stride(0, reach) : STAND
      const ease = (rate: number) => (still ? 1 : 1 - Math.exp(-dt * rate))
      pose = pose.map((v, i) => v + (target[i]! - v) * ease(walking ? 40 : 13))
      turn += (dir - turn) * ease(28)
      if (follow) { camera += (aim() - camera) * ease(6); look() }
      draw(now)
      const best = nearest()
      const id = best && best.far < 45 ? best.id : undefined
      if (id !== close) setNear((close = id))
      const spot = live.current.goto && site.places[slot(live.current.goto)]?.box
      const middle = spot ? spot[0] + spot[2] / 2 : camera
      const side = middle < camera ? 'left' : middle > camera + el.clientWidth / scale ? 'right' : undefined
      if (side !== hiding) setOff((hiding = side))
    }
    const nearest = () => live.current.devices.filter((d) => site.places[slot(d.id)]).map(({ id }) => ({ id, far: distance(at, site.places[slot(id)]!.stand) })).sort((a, b) => a.far - b.far)[0]

    const loop = (now: number) => { frame = requestAnimationFrame(loop); tick(now) }
    const stop = () => { path = []; goal = undefined; held = '' }
    function go(to: Point, device?: string) {
      if (live.current.paused) return
      goal = device
      wait = 0
      path = route(at, to)
      if (distance(at, to) > 0.5) seated = false
    }
    engine.current = {
      go,
      play: () => { cancelAnimationFrame(frame); before = performance.now(); frame = requestAnimationFrame(loop) },
      pause: () => { cancelAnimationFrame(frame); stop() },
    }

    function onDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement
      if (live.current.paused || e.ctrlKey || e.metaKey || e.altKey || target.closest('input, textarea, select, [contenteditable]')) return
      const key = e.key.toLowerCase()
      const way = KEYS[key]
      if (way) {
        e.preventDefault()
        if (e.repeat || held === key) return
        held = key
        // Sinon Entrée rejouerait l'appareil qu'on vient de quitter.
        if (el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        go(toward(way, at))
      } else if (key === 'enter' && !e.repeat && !goal && !target.closest('button, a')) {
        const best = nearest()
        if (best) go(site.places[slot(best.id)]!.stand, best.id)
      }
    }
    const onUp = (e: KeyboardEvent) => { if (e.key.toLowerCase() === held) stop() }
    const onBlur = () => { if (held) stop() }
    const size = new ResizeObserver(fit)
    size.observe(el)
    fit()
    draw(0)
    addEventListener('keydown', onDown)
    addEventListener('keyup', onUp)
    addEventListener('blur', onBlur)
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      removeEventListener('keydown', onDown)
      removeEventListener('keyup', onUp)
      removeEventListener('blur', onBlur)
    }
    // Changer de lieu recrée le monde : tout part de son plan.
  }, [])

  useEffect(() => {
    if (paused) engine.current!.pause()
    else engine.current!.play()
  }, [paused])

  function onFloor(e: MouseEvent) {
    if ((e.target as Element).closest('button')) return
    const box = map.current!.getBoundingClientRect()
    const to = floor({ x: x0 + ((e.clientX - box.left) / box.width) * w0, y: y0 + ((e.clientY - box.top) / box.height) * h0 })
    ring.current!.setAttribute('transform', `translate(${to.x} ${to.y + 3})`)
    ring.current!.animate([{ opacity: 0.9 }, { opacity: 0 }], 700)
    engine.current!.go(to)
  }

  return (
    <div ref={root} className="world" data-place={place} data-paused={paused || undefined} inert={paused}
      // Double clic sur « Aller au PC » : on est déjà debout au second, qui tomberait sur le décor et changerait de route.
      onClickCapture={(e) => { if (e.detail > 1) e.stopPropagation() }} onClick={onFloor}>
      <div ref={map} className="world-map" style={{ aspectRatio: `${w0} / ${h0}` }}>
        <svg viewBox={site.box.join(' ')} aria-hidden="true">
          <defs><linearGradient id="beam"><stop offset="0" stopColor="#ffe9b0" stopOpacity="0" /><stop offset="1" stopColor="#ffe9b0" stopOpacity=".5" /></linearGradient></defs>
          <path className="beam" d="M1090 158L560 90V226L1090 168Z" fill="url(#beam)" />
          {backdrop}
          {underground}
          <Place id={place} />
          <Network site={site} guests={guests} />
          {lift && <g ref={cabin}><Cabin x={site.shafts[0]![0]} /></g>}
          <ellipse ref={ring} rx="15" ry="4" fill="none" stroke="#f4bf45" strokeWidth="3" opacity="0" />
          <g ref={person}><ellipse rx="13" ry="2.6" fill="#1d2342" opacity=".28" />{body}</g>
        </svg>
        {devices.map(({ id, name }) => {
          const spot = site.places[slot(id)]
          if (!spot) return null
          const [x, y, w, h] = spot.box
          return (
            <button key={id} type="button" className="spot" data-near={near === id || undefined} data-goto={goto === id || undefined}
              style={{ ...percent(site, x, y), width: `${(w / w0) * 100}%`, height: `${(h / h0) * 100}%` }}
              onClick={() => engine.current!.go(spot.stand, id)}>
              <span>{name}</span>
            </button>
          )
        })}
      </div>
      {off && goto && <button type="button" className="edge" data-side={off} onClick={() => engine.current!.go(site.places[slot(goto)]!.stand, goto)}>{devices.find((d) => d.id === goto)?.name}</button>}
    </div>
  )
}

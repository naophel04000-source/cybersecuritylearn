import { useEffect, useRef, type ReactNode } from 'react'

export const W = 1200
export const H = 520

/** Position de l'étiquette de chaque appareil sur le plan. */
export const SPOTS: Record<string, [number, number]> = {
  poste: [230, 132], imprimante: [600, 132], serveur: [172, 300], switch: [400, 300],
  router: [640, 300], intrus: [520, 456], camera: [880, 196], phare: [1090, 112],
}

export const spotStyle = (id: string) => {
  const [x, y] = SPOTS[id]!
  return { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }
}

type Points = [number, number][]
const CABLES: Record<string, Points> = {
  'poste>switch': [[230, 236], [230, 262], [392, 262], [392, 334]],
  'imprimante>switch': [[600, 236], [600, 262], [408, 262], [408, 334]],
  'serveur>switch': [[196, 346], [372, 346]],
  'intrus>switch': [[520, 408], [414, 408], [414, 356]],
  'switch>router': [[428, 346], [614, 346]],
  'router>camera': [[650, 358], [650, 447], [880, 447], [880, 250]],
  'router>phare': [[632, 358], [632, 463], [1090, 463], [1090, 400]],
}
const cable = (a: string, b: string): Points => CABLES[`${a}>${b}`] ?? [...(CABLES[`${b}>${a}`] ?? [])].reverse()
const line = (p: Points) => 'M' + p.map((q) => q.join(' ')).join('L')

export type Trip = { id: number; path: string[]; ok: boolean }
export const TRIP_MS = 3200

/** Le paquet parcourt les câbles, change de couleur en changeant de réseau, puis revient. */
function Packet({ trip }: { trip: Trip }) {
  const track = useRef<SVGPathElement>(null)
  const dot = useRef<SVGGElement>(null)
  const points = trip.path.slice(1).flatMap((id, i) => cable(trip.path[i]!, id))
  const atRouter = trip.path.indexOf('router')
  const before = trip.path.slice(1, atRouter + 1).flatMap((id, i) => cable(trip.path[i]!, id))

  useEffect(() => {
    const path = track.current
    const mark = dot.current
    if (!path || !mark) return
    const total = path.getTotalLength()
    const crossing = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    crossing.setAttribute('d', before.length ? line(before) : 'M0 0')
    const border = atRouter > 0 ? crossing.getTotalLength() : Infinity
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const t0 = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / TRIP_MS)
      const there = trip.ok ? 1 - Math.abs(2 * t - 1) : Math.min(1, t * 2)
      const at = (still ? 1 : there) * total
      const { x, y } = path.getPointAtLength(at)
      mark.setAttribute('transform', `translate(${x} ${y})`)
      mark.dataset.zone = at > border ? 'away' : 'home'
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // Un trajet ne change jamais : seul son id compte.
  }, [trip.id])

  if (points.length < 2) return null
  return (
    <g className="packet">
      <path ref={track} d={line(points)} className="track" />
      <g ref={dot} data-zone="home">
        <rect x="-15" y="-11" width="30" height="22" rx="3" />
        <path d="M-15 -8L0 3L15 -8" />
      </g>
    </g>
  )
}

const Container = ({ x, y, c }: { x: number; y: number; c: string }) => (
  <g transform={`translate(${x} ${y})`}>
    <rect width="78" height="36" fill={c} />
    {[13, 26, 39, 52, 65].map((i) => <path key={i} d={`M${i} 4V32`} stroke="#1d234240" strokeWidth="3" />)}
  </g>
)

export const backdrop = (
  <g>
    <circle cx="1010" cy="330" r="62" fill="#ffd9a0" />
    <path d="M-2000 392H4000V520H-2000Z" fill="#35608a" />
    {[[985, 404, 60], [960, 416, 110], [1150, 410, 70]].map(([x, y, w]) => <path key={x} d={`M${x} ${y}h${w}`} className="glint" stroke="#ffd9a0" strokeWidth="3" opacity=".6" />)}
    <g stroke="#59497c" strokeWidth="9" fill="none"><path d="M800 430V120M850 430V120M770 128H1000M825 120V80L980 126M825 80L772 126" /><path d="M960 130V210" strokeWidth="3" /></g>
    <path d="M-2000 430H985V1400H-2000Z" fill="#2a2547" />
    <path d="M-2000 430H985V438H-2000Z" fill="#6b5a83" />
    <path d="M985 452H4000V1400H985Z" fill="#274a70" />
    <Container x={795} y={394} c="#c8483d" /><Container x={905} y={394} c="#2f8a9c" /><Container x={795} y={358} c="#eeb436" />
    <g><path d="M1066 400L1074 176H1106L1114 400Z" fill="#fff3e2" /><path d="M1072 230H1108L1110 280H1070ZM1068 335H1112L1114 385H1066Z" fill="#c8483d" /><rect x="1070" y="150" width="40" height="26" fill="#ffe08a" /><path d="M1064 150L1090 130L1116 150Z" fill="#c8483d" /><path d="M1040 400H1140L1160 432H1020Z" fill="#453a63" /></g>
  </g>
)

/** Deux portes ouvertes, vues par la tranche : cloison de l'étage et sortie vers le quai. */
const doors = (
  <g>
    <path d="M418 168H432V246H418Z" fill="#e2b981" /><path d="M418 246H432V256H418Z" fill="#b9825a" />
    <path d="M415 246V165H435V246" fill="none" stroke="#6d4630" strokeWidth="4" />
    <path d="M437 168L456 174V252L437 246Z" fill="#a8703f" /><circle cx="451" cy="213" r="2" fill="#f4bf45" />
    <path d="M768 340V424" stroke="#1d2342" strokeWidth="4" /><path d="M780 340L800 347V438L780 430Z" fill="#2f8a9c" /><path d="M784 351L796 355V378L784 375Z" fill="#ffe08a" /><circle cx="795" cy="394" r="2" fill="#f4bf45" />
    <path d="M764 334H806L800 340H764Z" fill="#c8483d" />
  </g>
)

/** Escalier raide de bateau, de (748, 420) au palier (668, 246), par une trémie dans le plancher. */
const stairs = (
  <g>
    <path d="M664 246H766V270H664Z" fill="#6c97ab" /><path d="M664 246H670V270H664Z" fill="#2a2547" />
    <path d="M694 246V216M728 246V216M762 246V216M690 216H766" fill="none" stroke="#1d2342" strokeWidth="3" />
    <path d="M668 254L744 420" stroke="#1d2342" strokeWidth="6" />
    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => <path key={i} d={`M${661 + (80 * i) / 12} ${248 + 14.5 * i}h17`} stroke="#453a63" strokeWidth="4" />)}
    <path d="M680 272V240M714 346V314M748 420V388M672 222L752 396" fill="none" stroke="#eeb436" strokeWidth="3" strokeLinecap="round" />
  </g>
)

export const building = (
  <g>
    <path d="M70 92H780V340H766V430H70Z" fill="#453a63" /><path d="M56 78H794V94H56Z" fill="#2a2547" />
    <path d="M84 100H420V256H84ZM430 100H766V256H430Z" fill="#f6d7a3" />
    <path d="M84 270H766V430H84Z" fill="#89b3c4" />
    <path d="M84 246H420V256H84ZM430 246H766V256H430Z" fill="#b9825a" />
    <path d="M84 420H766L792 430H84Z" fill="#5a7f95" />
    {doors}
    {stairs}
    <path d="M330 150h66v56h-66zM686 150h56v56h-56z" fill="#6b5a8e" /><path d="M363 150v56M714 150v56" stroke="#f6d7a3" strokeWidth="4" />
    <g fill="#5d8a5a"><path d="M118 246V206C98 200 100 176 118 184C122 164 142 172 134 194C146 198 138 212 126 210V246Z" /></g><path d="M110 228h24l-4 18h-16z" fill="#c8483d" />
  </g>
)

export const devices = (
  <g>
    <g><path d="M146 200V229H168M157 229V241M146 246V241H168V246" fill="none" stroke="#38437a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><path d="M170 214H296V221H170ZM178 221V246M288 221V246" stroke="#6d4630" strokeWidth="6" fill="#6d4630" /><rect x="206" y="172" width="54" height="36" rx="3" fill="#1d2342" /><rect x="211" y="177" width="44" height="26" fill="#6fd6c5" /><path d="M233 208V214" stroke="#1d2342" strokeWidth="8" /><path d="M180 211H200V214H180Z" fill="#1d2342" /></g>
    <g><rect x="566" y="214" width="68" height="32" fill="#8a5a3c" /><rect x="562" y="184" width="76" height="30" rx="4" fill="#fff" /><rect x="574" y="172" width="52" height="13" fill="#d8dcec" /><rect x="576" y="200" width="48" height="6" fill="#1d2342" /><circle cx="628" cy="192" r="3" fill="#2f8a9c" /></g>
    <g><rect x="146" y="332" width="52" height="88" rx="3" fill="#1d2342" />{[340, 356, 372, 388, 404].map((y) => <g key={y}><rect x="151" y={y} width="42" height="11" fill="#38437a" /><circle className="led" cx="157" cy={y + 5.5} r="2.5" fill="#6fd6c5" /></g>)}</g>
    <g><rect x="368" y="332" width="64" height="26" rx="3" fill="#1d2342" />{[376, 388, 400, 412].map((x) => <rect key={x} x={x} y="342" width="8" height="8" fill="#eeb436" />)}</g>
    <g><path d="M622 334V318M660 334V318" stroke="#1d2342" strokeWidth="5" /><rect x="612" y="332" width="58" height="28" rx="6" fill="#fff" /><circle cx="626" cy="346" r="3.5" fill="#2f8a9c" /><circle cx="638" cy="346" r="3.5" fill="#eeb436" /></g>
    <g><path d="M880 430V244" stroke="#1d2342" strokeWidth="7" /><path d="M858 226L904 236L900 254L854 244Z" fill="#fff" /><circle cx="858" cy="236" r="6" fill="#1d2342" /></g>
  </g>
)

const seated = (
  <g><circle cx="166" cy="186" r="12" fill="#a8623e" /><path d="M154 183C152 168 180 168 179 182Z" fill="#33203a" /><path d="M150 246V216C150 198 182 198 182 214L204 212V220L180 226V246Z" fill="#c8483d" /></g>
)

/** Les câbles, et l'appareil branché sans permission. */
export const Network = ({ intruder }: { intruder: boolean }) => (
  <g>
    <g className="cables">{Object.entries(CABLES).map(([id, p]) => (intruder || !id.startsWith('intrus')) && <path key={id} className={id.startsWith('router') ? 'outside' : undefined} d={line(p)} />)}</g>
    {intruder && <g><rect x="500" y="394" width="40" height="22" rx="2" fill="#1d2342" /><rect x="504" y="398" width="32" height="14" fill="#ff8a73" /><path d="M492 416H548L544 422H496Z" fill="#d8dcec" /></g>}
  </g>
)

export function Scene({ trip, intruder, children }: { trip: Trip | null; intruder: boolean; children: ReactNode }) {
  return (
    <div className="stage">
      <div className="map">
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          {backdrop}
          {building}
          {devices}
          {seated}
          <Network intruder={intruder} />
          {trip && <Packet key={trip.id} trip={trip} />}
        </svg>
        {children}
      </div>
    </div>
  )
}

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import type { Network as Net } from '../engine/network'
import { EXTRAS, type SiteId } from '../missions/company'
import { levelY, SITES, slot, type KindId, type Points, type Site } from './places'

/** Les appareils qui ne sont là que le temps d'une mission. */
export const guestsOf = (net: Net) => net.devices.map((d) => d.id).filter((id) => id === 'intrus' || slot(id) !== id)

/** Place un point du dessin sur la page, en pourcentage du cadre du lieu. */
export const percent = ({ box: [x0, y0, w, h] }: Site, x: number, y: number) => ({ left: `${((x - x0) / w) * 100}%`, top: `${((y - y0) / h) * 100}%` })
/** Sur le plan, seuls les appareils dont les missions parlent ont une étiquette, et celui qu'on montre ou qu'on règle à distance. */
export const spotStyle = (site: SiteId, id: string, lit = false) => {
  const place = SITES[site].places[slot(id)]
  return place && (lit || !EXTRAS[site].some((e) => e.id === id)) ? percent(SITES[site], ...place.spot) : null
}

const cable = (site: Site, a: string, b: string): Points => site.cables[`${slot(a)}>${slot(b)}`] ?? [...(site.cables[`${slot(b)}>${slot(a)}`] ?? [])].reverse()
const line = (p: Points) => 'M' + p.map((q) => q.join(' ')).join('L')

/** Un grand lieu tient dans le même cadre : on y épaissit les traits et le paquet d'autant. */
const zoomOf = (site: Site) => site.box[2] / 1200

export type Trip = { id: number; path: string[]; ok: boolean }
export const TRIP_MS = 3200

/** Le paquet parcourt les câbles, change de couleur en changeant de réseau, puis revient. */
function Packet({ trip, site }: { trip: Trip; site: Site }) {
  const track = useRef<SVGPathElement>(null)
  const dot = useRef<SVGGElement>(null)
  const points = trip.path.slice(1).flatMap((id, i) => cable(site, trip.path[i]!, id))
  const atRouter = trip.path.indexOf('router')
  const before = trip.path.slice(1, atRouter + 1).flatMap((id, i) => cable(site, trip.path[i]!, id))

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
      mark.setAttribute('transform', `translate(${x} ${y}) scale(${zoomOf(site)})`)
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
    <circle className="sun" cx="1010" cy="330" r="62" fill="#ffd9a0" />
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

/** La sortie vers le quai, porte ouverte, vue par la tranche. */
const exit = (
  <g>
    <path d="M768 340V424" stroke="#1d2342" strokeWidth="4" /><path d="M780 340L800 347V438L780 430Z" fill="#2f8a9c" /><path d="M784 351L796 355V378L784 375Z" fill="#ffe08a" /><circle cx="795" cy="394" r="2" fill="#f4bf45" />
    <path d="M764 334H806L800 340H764Z" fill="#c8483d" />
  </g>
)
/** Cloison de l'étage du petit bureau, porte ouverte. */
const partition = (
  <g>
    <path d="M418 168H432V246H418Z" fill="#e2b981" /><path d="M418 246H432V256H418Z" fill="#b9825a" />
    <path d="M415 246V165H435V246" fill="none" stroke="#6d4630" strokeWidth="4" />
    <path d="M437 168L456 174V252L437 246Z" fill="#a8703f" /><circle cx="451" cy="213" r="2" fill="#f4bf45" />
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

/** Posée au sol de l'étage du petit bureau, à gauche. */
const plant = <g><path d="M118 246V206C98 200 100 176 118 184C122 164 142 172 134 194C146 198 138 212 126 210V246Z" fill="#5d8a5a" /><path d="M110 228h24l-4 18h-16z" fill="#c8483d" /></g>

const office = (
  <g>
    <path d="M70 92H780V340H766V430H70Z" fill="#453a63" /><path d="M56 78H794V94H56Z" fill="#2a2547" />
    <path d="M84 100H420V256H84ZM430 100H766V256H430Z" fill="#f6d7a3" />
    <path d="M84 270H766V430H84Z" fill="#89b3c4" />
    <path d="M84 246H420V256H84ZM430 246H766V256H430Z" fill="#b9825a" />
    <path d="M84 420H766L792 430H84Z" fill="#5a7f95" />
    {partition}
    {exit}
    {stairs}
    <path d="M330 150h66v56h-66zM686 150h56v56h-56z" fill="#6b5a8e" /><path d="M363 150v56M714 150v56" stroke="#f6d7a3" strokeWidth="4" />
    {plant}
  </g>
)

const desk = <g><path d="M146 200V229H168M157 229V241M146 246V241H168V246" fill="none" stroke="#38437a" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><path d="M170 214H296V221H170ZM178 221V246M288 221V246" stroke="#6d4630" strokeWidth="6" fill="#6d4630" /><rect x="206" y="172" width="54" height="36" rx="3" fill="#1d2342" /><rect x="211" y="177" width="44" height="26" fill="#6fd6c5" /><path d="M233 208V214" stroke="#1d2342" strokeWidth="8" /><path d="M180 211H200V214H180Z" fill="#1d2342" /></g>
const printer = <g><rect x="566" y="214" width="68" height="32" fill="#8a5a3c" /><rect x="562" y="184" width="76" height="30" rx="4" fill="#fff" /><rect x="574" y="172" width="52" height="13" fill="#d8dcec" /><rect x="576" y="200" width="48" height="6" fill="#1d2342" /><circle cx="628" cy="192" r="3" fill="#2f8a9c" /></g>
const rack = <g><rect x="146" y="332" width="52" height="88" rx="3" fill="#1d2342" />{[340, 356, 372, 388, 404].map((y) => <g key={y}><rect x="151" y={y} width="42" height="11" fill="#38437a" /><circle className="led" cx="157" cy={y + 5.5} r="2.5" fill="#6fd6c5" /></g>)}</g>
const hub = <g><rect x="368" y="332" width="64" height="26" rx="3" fill="#1d2342" />{[376, 388, 400, 412].map((x) => <rect key={x} x={x} y="342" width="8" height="8" fill="#eeb436" />)}</g>
const box = <g><path d="M622 334V318M660 334V318" stroke="#1d2342" strokeWidth="5" /><rect x="612" y="332" width="58" height="28" rx="6" fill="#fff" /><circle cx="626" cy="346" r="3.5" fill="#2f8a9c" /><circle cx="638" cy="346" r="3.5" fill="#eeb436" /></g>
const cam = <g><path d="M880 430V244" stroke="#1d2342" strokeWidth="7" /><path d="M858 226L904 236L900 254L854 244Z" fill="#fff" /><circle cx="858" cy="236" r="6" fill="#1d2342" /></g>

type Look = { shirt: string; hair: string; skin: string }
const ME: Look = { shirt: '#c8483d', hair: '#33203a', skin: '#a8623e' }
const TEAM: Record<string, Look> = {
  lea: { shirt: '#2f8a9c', hair: '#7a3b22', skin: '#e6b48e' }, nina: { shirt: '#eeb436', hair: '#1d1a2e', skin: '#8c4f31' }, timo: { shirt: '#5d8a5a', hair: '#c98a3a', skin: '#e8bd98' },
  oda: { shirt: '#6b5a8e', hair: '#d8dcec', skin: '#e2ab84' }, marc: { shirt: '#38437a', hair: '#33203a', skin: '#c98f68' }, accueil: { shirt: '#c8483d', hair: '#6d4630', skin: '#e6b48e' },
}
const Sitting = ({ shirt, hair, skin }: Look) => (
  <g><circle cx="166" cy="186" r="12" fill={skin} /><path d="M154 183C152 168 180 168 179 182Z" fill={hair} /><path d="M150 246V216C150 198 182 198 182 214L204 212V220L180 226V246Z" fill={shirt} /></g>
)

/** Le client attend à côté de l'établi, tourné vers son PC. */
const Standing = ({ shirt, hair, skin }: Look) => (
  <g transform="translate(346 420)" strokeLinecap="round" fill="none">
    <ellipse rx="13" ry="2.6" fill="#1d2342" opacity=".28" /><path d="M-2 -28V-2M4 -28V-2" stroke="#2b3466" strokeWidth="7" /><path d="M-8 -1H0M-2 -1H6" stroke="#1d2342" strokeWidth="4" />
    <path d="M-6 -26V-42C-6 -50 8 -50 8 -42V-26Z" fill={shirt} /><path d="M3 -44L1 -30L-7 -28" stroke={shirt} strokeWidth="6" strokeLinejoin="round" /><circle cx="-8" cy="-28" r="2.9" fill={skin} />
    <path d="M1 -48V-52" stroke={skin} strokeWidth="5" /><circle cx="0" cy="-60" r="9" fill={skin} /><path d="M-9 -63C-9 -74 11 -74 10 -60C9 -54 7 -52 5 -52C6 -58 2 -64 -9 -63Z" fill={hair} /><circle cx="-5" cy="-60" r="1.1" fill="#33203a" />
  </g>
)
const workbench = <g><path d="M246 392H330V400H246ZM254 400V420M322 400V420M254 411H322" stroke="#6d4630" strokeWidth="5" fill="#8a5a3c" /><path d="M250 392V376M250 376L262 368" fill="none" stroke="#1d2342" strokeWidth="3" /><path d="M258 372L270 366L266 360Z" fill="#c8483d" /></g>
const laptop = <g><rect x="278" y="362" width="38" height="26" rx="2" fill="#1d2342" /><rect x="281" y="365" width="32" height="20" fill="#6fd6c5" /><path d="M272 388H322L318 392H276Z" fill="#d8dcec" /></g>

/** Une baie : une armoire de serveurs, de 46 de large. */
const Bay = ({ x, live }: { x: number; live?: boolean }) => (
  <g transform={`translate(${x} 286)`}>
    <rect width="46" height="134" rx="3" fill="#1d2342" />
    {[8, 23, 38, 53, 68, 83, 98, 113].map((y, i) => <g key={y}><rect x="5" y={y} width="36" height="11" fill={i % 3 === 2 ? '#4a5796' : '#38437a'} /><path d={`M20 ${y + 5.5}h16`} stroke="#1d2342" strokeWidth="3" strokeDasharray="2 2" /><circle className={live ? 'led' : undefined} cx="11" cy={y + 5.5} r="2.5" fill={i % 4 === 3 ? '#f4bf45' : '#6fd6c5'} /></g>)}
  </g>
)
const bays = <g>{[0, 50, 100, 150].map((x) => <Bay key={x} x={x} live />)}</g>
const core = (
  <g><rect x="364" y="300" width="72" height="120" rx="3" fill="#1d2342" />{[308, 334, 360, 386].map((y) => <g key={y}><rect x="370" y={y} width="60" height="20" fill="#38437a" />{[376, 386, 396, 406, 416].map((x) => <path key={x} d={`M${x} ${y + 4}h7v5h-7zM${x} ${y + 11}h7v5h-7z`} fill="#eeb436" />)}</g>)}</g>
)
const firewall = (
  <g><path d="M6 368V420M60 368V420" stroke="#1d2342" strokeWidth="5" /><rect y="324" width="66" height="44" rx="4" fill="#c8483d" /><path d="M0 339H66M0 354H66M22 324V339M46 324V339M12 339V354M34 339V354M56 339V354M22 354V368M46 354V368" stroke="#fff3e2" strokeWidth="2.5" /></g>
)
const access = <g><path d="M25 100V108" stroke="#1d2342" strokeWidth="5" /><path d="M4 118C6 106 44 106 46 118Z" fill="#fff" /><circle cx="25" cy="114" r="2.5" fill="#2f8a9c" /><path d="M14 126C20 131 30 131 36 126M8 132C18 141 32 141 42 132" fill="none" stroke="#6fd6c5" strokeWidth="2.5" /></g>
/** Le mur du SOC : trafic, carte du port, alertes. */
const screens = (
  <g>
    <rect width="226" height="92" y="112" rx="4" fill="#12162e" /><path d="M6 118H96V160H6ZM6 164H96V198H6ZM100 118H168V198H100ZM172 118H220V198H172Z" fill="#26305c" />
    <path d="M10 152L22 142L32 148L44 128L56 140L68 134L80 146L92 130" fill="none" stroke="#6fd6c5" strokeWidth="2.5" />
    {[12, 22, 32, 42, 52, 62, 72, 82].map((x, i) => <path key={x} d={`M${x} 194v-${[8, 14, 10, 22, 12, 18, 9, 15][i]}`} stroke={i === 3 ? '#ff8a73' : '#4a5796'} strokeWidth="6" />)}
    <path d="M108 172C116 150 124 158 134 142S156 128 162 136V190H108Z" fill="#38437a" /><circle className="led" cx="134" cy="152" r="4" fill="#6fd6c5" /><circle cx="152" cy="164" r="4" fill="#6fd6c5" /><circle cx="120" cy="176" r="4" fill="#ff8a73" />
    {[126, 138, 150, 162, 174, 186].map((y, i) => <g key={y}><circle cx="179" cy={y} r="2.5" fill={i === 1 ? '#ff8a73' : '#6fd6c5'} /><path d={`M186 ${y}h${[26, 28, 18, 24, 28, 14][i]}`} stroke="#7a86c4" strokeWidth="3" /></g>)}
  </g>
)
const ART: Record<KindId, ReactNode> = { bureau: desk, imprimante: printer, serveur: rack, baies: bays, switch: hub, coeur: core, router: box, parefeu: firewall, etabli: workbench, intrus: null, ecrans: screens, borne: access, camera: cam, phare: null }

/** Des fenêtres hautes : les écrans et les têtes passent dessous. */
const windows = (xs: number[], pane = '#6b5a8e') => <path d={xs.map((x) => `M${x} 112h40v34h-40zM${x + 44} 112h40v34h-40z`).join('')} fill={pane} />
const at = (x: number, level: number, node: ReactNode, key?: string) => <g key={key} transform={`translate(${x} ${levelY(level) - 246})`}>{node}</g>
const meeting = (
  <g><path d="M60 214H220V221H60ZM76 221V246M204 221V246" stroke="#6d4630" strokeWidth="6" fill="#6d4630" /><rect x="92" y="148" width="96" height="46" rx="3" fill="#1d2342" /><path d="M100 184L118 168L132 176L152 158L180 170" fill="none" stroke="#f4bf45" strokeWidth="3" />{[34, 238].map((x) => <path key={x} d={`M${x - 12} 204V229H${x + 12}M${x} 229V246`} fill="none" stroke="#38437a" strokeWidth="5" strokeLinecap="round" />)}</g>
)
const shelf = <g><path d="M0 164H70V246H0Z" fill="#8a5a3c" /><path d="M5 170H65V188H5ZM5 194H65V212H5ZM5 218H65V240H5Z" fill="#5c3a28" /><path d="M10 188V174M17 188V176M24 188V172M44 188V175M51 188V173M12 212V198M30 212V197M37 212V200M58 212V198" stroke="#eeb436" strokeWidth="5" /><path d="M14 240V224M22 240V222M40 240V226M55 240V223" stroke="#2f8a9c" strokeWidth="6" /></g>
const glass = (x: number, y: number) => <path d={`M${x} ${y - 146}V${y}`} stroke="#a9d3d8" strokeWidth="5" opacity=".7" />

/** Un immeuble à étages : ses murs, ses pièces, son ascenseur. `rooms` : étage, début, fin, couleur. */
function Tower({ site, rooms, children }: { site: Site; rooms: [level: number, from: number, to: number, fill: string][]; children: ReactNode }) {
  const floors = site.levels.map(({ y, from, to }, i) => ({ y, x0: from - 16, x1: i ? to + 14 : 766 }))
  const top = floors.at(-1)!
  const lift = site.shafts[0]![0]
  return (
    <g>
      {floors.map(({ y, x0, x1 }) => <path key={y} d={`M${x0 - 28} ${y - 168}H${x1 + 28}V${y - 150}H${x0 - 28}Z`} fill="#2a2547" />)}
      {floors.map(({ y, x0, x1 }, i) => <path key={y} d={`M${x0 - 14} ${y - 154}H${x1 + 14}V${i ? y + 14 : 340}H${x1}V${y + 10}H${x0 - 14}Z`} fill="#453a63" />)}
      <g transform={`translate(${top.x1 + 180} ${levelY(floors.length - 2) - 168})`}><path d="M-60 0V-18M60 0V-18" stroke="#2a2547" strokeWidth="6" /><text y="-20" fontSize="40" fontWeight="800" letterSpacing="4" textAnchor="middle" fill="#ffe08a">QUAI 9</text></g>
      {rooms.map(([level, from, to, fill]) => <path key={`${level}${from}`} d={`M${from} ${levelY(level) - (level ? 146 : 150)}H${to}V${levelY(level)}H${from}Z`} fill={fill} />)}
      {floors.map(({ y, x0, x1 }, i) => (i ? <path key={y} d={`M${x0} ${y}H${x1}V${y + 10}H${x0}Z`} fill="#b9825a" /> : <path key={y} d={`M${x0} ${y}H766L792 430H${x0}Z`} fill="#5a7f95" />))}
      {children}
      <path d={`M${lift - 30} ${top.y - 146}H${lift + 30}V420H${lift - 30}Z`} fill="#1d2342" opacity=".55" />
      <path d={`M${lift - 30} ${top.y - 146}V420M${lift + 30} ${top.y - 146}V420`} stroke="#a9d3d8" strokeWidth="4" /><path d={`M${lift} ${top.y - 146}V420`} stroke="#8d9ac0" strokeWidth="2" />
      {exit}
    </g>
  )
}
/** La cabine, au sol de l'étage. Elle se dessine derrière le personnage. */
export const Cabin = ({ x }: { x: number }) => (
  <g><path d={`M${x - 26} -98H${x + 26}V0H${x - 26}Z`} fill="#f6d7a3" /><path d={`M${x - 26} -98H${x + 26}V-90H${x - 26}ZM${x - 26} -5H${x + 26}V0H${x - 26}Z`} fill="#6d4630" /><path d={`M${x - 18} -46H${x + 18}`} stroke="#b9825a" strokeWidth="3" /></g>
)

const CITY = '#3a4a86'
const BUILDINGS: Record<SiteId, ReactNode> = {
  bureau: office,
  entreprise: (
    <Tower site={SITES.entreprise} rooms={[[0, -420, -60, '#5d86a3'], [0, -60, 766, '#89b3c4'], [1, -420, 766, '#f6d7a3'], [2, -420, 304, '#e8c3a4']]}>
      {glass(-60, 420)}
      {at(0, 1, windows([-370, -230, 80, 220, 360, 500, 640]))}{at(-235, 1, shelf)}{at(330, 1, plant)}{at(-520, 2, plant)}{at(125, 2, shelf)}{at(0, 2, windows([-370, -230, 70]))}
    </Tower>
  ),
  siege: (
    <Tower site={SITES.siege} rooms={[[0, -900, -90, '#33406f'], [0, -90, 766, '#7fa6bd'], [1, -900, 766, '#e6cda6'], [2, -900, -520, '#352f5e'], [2, -520, -90, '#4a4378'], [2, -90, 766, '#d9bfa8'], [3, -400, 400, '#efd6ae']]}>
      <path d="M-900 414H-90V420H-900Z" fill="#4a5796" /><g opacity=".9">{[-876, -826, -776, -726].map((x) => <Bay key={x} x={x} />)}</g>
      {glass(-90, 420)}{glass(-90, 72)}
      {at(0, 1, windows([-860, -720, -580, -440, -300, 80, 220, 360, 500, 640], CITY))}{at(0, 3, windows([90, 260], CITY))}
      {at(320, 1, shelf)}{at(420, 1, plant)}{at(500, 1, shelf)}{at(600, 1, shelf)}
      {at(80, 2, meeting)}{at(420, 2, meeting)}{at(260, 2, plant)}{at(600, 2, plant)}
      {at(-360, 3, meeting)}{at(-490, 3, plant)}{at(300, 3, shelf)}
    </Tower>
  ),
}

/** Le lieu, ses appareils et les collègues à leur bureau. */
export const Place = ({ id }: { id: SiteId }) => (
  <g>
    {BUILDINGS[id]}
    {Object.entries(SITES[id].places).map(([name, { kind, dx, dy }]) => <g key={name} transform={`translate(${dx} ${dy})`}>{ART[kind]}{TEAM[name] && <Sitting {...TEAM[name]} />}</g>)}
  </g>
)

/** Les câbles, et les appareils de passage : le PC d'un client avec lui, ou un boîtier branché sans permission. */
export const Network = ({ site, guests }: { site: Site; guests: string[] }) => {
  const client = guests.find((id) => slot(id) === 'etabli')
  const intruder = guests.includes('intrus')
  return (
  <g>
    <g className="cables">{Object.entries(site.cables).map(([id, p]) => (intruder || !id.startsWith('intrus')) && (client || !id.startsWith('etabli')) && <path key={id} className={/camera|phare/.test(id) ? 'outside' : undefined} d={line(p)} />)}</g>
    {intruder && site.places.intrus && <g><rect x="500" y="394" width="40" height="22" rx="2" fill="#1d2342" /><rect x="504" y="398" width="32" height="14" fill="#ff8a73" /><path d="M492 416H548L544 422H496Z" fill="#d8dcec" /></g>}
    {client && site.places.etabli && <g>{laptop}<Standing {...(TEAM[client.slice(3)] ?? TEAM.accueil!)} /></g>}
  </g>
  )
}

export function Scene({ trip, guests, place, aim, children }: { trip: Trip | null; guests: string[]; place: SiteId; /** L'appareil dont on parle : sur un téléphone, le plan défile jusqu'à lui. */ aim?: string; children: ReactNode }) {
  const site = SITES[place]
  const [, , w, h] = site.box
  const me = site.places.poste!
  const stage = useRef<HTMLDivElement>(null)
  const middle = ((aim && site.places[slot(aim)] ? site.places[slot(aim)]!.spot[0] : site.box[0] + w / 2) - site.box[0]) / w
  useEffect(() => {
    const el = stage.current!
    // Aussi à l'ouverture de la fenêtre : cachée, elle ne mesurait rien.
    const watch = new ResizeObserver(() => { el.scrollLeft = middle * el.scrollWidth - el.clientWidth / 2 })
    watch.observe(el)
    return () => watch.disconnect()
  }, [middle])
  return (
    <div ref={stage} className="stage" data-place={place}>
      <div className="map" style={{ '--fit': `${(100 * w) / h}cqh`, aspectRatio: `${w} / ${h}` } as CSSProperties}>
        <svg viewBox={site.box.join(' ')} aria-hidden="true" style={{ '--k': zoomOf(site) } as CSSProperties}>
          {backdrop}
          <Place id={place} />
          <g transform={`translate(${me.dx} ${me.dy})`}><Sitting {...ME} /></g>
          <Network site={site} guests={guests} />
          {trip && <Packet key={trip.id} trip={trip} site={site} />}
        </svg>
        {children}
      </div>
    </div>
  )
}

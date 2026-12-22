const RED = '#c8483d', TEAL = '#2f8a9c', YELLOW = '#eeb436', PURPLE = '#6b5a8e'
const STACK: [number, number, string][] = [
  [90, 762, TEAL], [212, 762, RED], [334, 762, PURPLE], [90, 706, YELLOW], [212, 706, TEAL], [212, 650, RED],
  [560, 762, YELLOW], [682, 762, TEAL], [560, 706, RED],
]
const Crane = ({ x, s }: { x: number; s: number }) => (
  <g transform={`translate(${x} 818) scale(${s})`} fill="none" stroke="#3d3464" strokeWidth="10">
    <path d="M0 0V-430M90 0V-430M-14 -200H104M-90 -430H400M45 -430V-520L370 -434M45 -520L-80 -434M0 0L90 -200M90 0L0 -200" />
    <path d="M250 -430V-290" strokeWidth="4" /><path d="M200 -290H300V-246H200Z" fill="#3d3464" />
  </g>
)

/** Le port au crépuscule, vu du bureau. */
export const Wallpaper = () => (
  <svg className="d-wall" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="dusk" x2="0" y2="1"><stop stopColor="#1c2450" /><stop offset=".5" stopColor="#6b5a8e" /><stop offset="1" stopColor="#f2a97a" /></linearGradient></defs>
    <path d="M0 0H1600V760H0Z" fill="url(#dusk)" />
    <circle cx="1190" cy="690" r="86" fill="#ffd9a0" />
    <path d="M0 720H1600V900H0Z" fill="#35608a" />
    <path d="M1120 742h150M1090 764h220M1150 788h110M1060 812h260" stroke="#ffd9a0" strokeWidth="5" opacity=".55" />
    <g><path d="M1448 730L1460 480H1500L1512 730Z" fill="#fff3e2" /><path d="M1457 545H1503L1506 606H1454ZM1451 668H1509L1512 730H1448Z" fill={RED} /><path d="M1456 448h48v32h-48z" fill="#ffe08a" /><path d="M1448 448L1480 422L1512 448Z" fill={RED} /><path d="M1400 726H1560L1590 768H1370Z" fill="#453a63" /></g>
    <Crane x={420} s={1} /><Crane x={820} s={.8} />
    <path d="M0 816H1010V900H0Z" fill="#2a2547" /><path d="M0 816H1010V826H0Z" fill="#6b5a83" />
    {STACK.map(([x, y, c]) => (
      <g key={`${x}${y}`} transform={`translate(${x} ${y})`}><path d="M0 0H118V54H0Z" fill={c} /><path d="M14 7V47M29 7V47M44 7V47M59 7V47M74 7V47M89 7V47M104 7V47" stroke="#1d234240" strokeWidth="5" /></g>
    ))}
  </svg>
)

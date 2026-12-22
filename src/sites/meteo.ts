import type { Site } from '.'

export const meteo: Site = {
  '/': `<style>
  :root { --accent: #1f5f8b; background: #e3eff8 }
  dl { display: flex; flex-wrap: wrap; gap: .5rem 2.5rem; margin: 0 0 1.2rem }
  dd { margin: 0; font-size: 1.7rem; font-weight: 700 }
</style>
<h1>Météo du port</h1>
<dl>
  <div><dt>Ciel</dt><dd>Clair</dd></div>
  <div><dt>Air</dt><dd>14 °C</dd></div>
  <div><dt>Vent</dt><dd>22 km/h</dd></div>
</dl>
<h2>Marée du jour</h2>
<svg viewBox="0 0 600 170" role="img" aria-label="Pleine mer à 7 h 10 et 19 h 30, basse mer à 13 h 20">
  <path d="M0 95C60 95 90 40 170 40S260 130 330 130S420 40 490 40S570 90 600 95V170H0Z" fill="#1f5f8b"/>
  <g fill="#1d2342" font-size="17" text-anchor="middle"><text x="170" y="28">7 h 10</text><text x="490" y="28">19 h 30</text></g>
  <text x="330" y="156" fill="#fff" font-size="17" text-anchor="middle">13 h 20</text>
</svg>
`,
}

import type { Site } from '.'

const style = `<style>
  :root { --accent: #23707f; background: #dfeef0 }
  article { background: #fff; border-radius: 10px; padding: 1rem 1.2rem; margin: 0 0 .9rem }
  article p { margin: 0 0 .4rem }
  small { color: #4d5478 }
  .photo { display: block; max-width: 230px }
  .photo svg { display: block; border-radius: 6px }
</style>
<p><a href="/"><b>Ancre</b></a>, le réseau des gens de mer</p>`

/** L'indice est au mur, derrière la tasse : aucun texte de la page ne le répète. */
const photo = `<svg viewBox="0 0 640 400" role="img" aria-label="Une tasse au premier plan. Derrière, un tableau au mur : porte B, relève à 6 h.">
  <path fill="#7fa9b8" d="M0 0H640V400H0Z"/><path fill="#8a5a3c" d="M0 290H640V400H0Z"/>
  <path fill="#f2a97a" d="M40 40H230V190H40Z"/><circle cx="150" cy="150" r="34" fill="#ffd9a0"/><path fill="#35608a" d="M40 160H230V190H40Z"/><path d="M40 40H230V190H40ZM135 40V190" fill="none" stroke="#fff" stroke-width="8"/>
  <path fill="#fff" stroke="#453a63" stroke-width="5" d="M420 62H590V158H420Z"/>
  <g fill="#1d2342" font-family="sans-serif" font-size="17"><text x="436" y="93" font-weight="700">PORTE B</text><text x="436" y="118">Relève : 6 h</text></g><path d="M436 134h70" stroke="#c8483d" stroke-width="4"/>
  <path d="M388 236C450 226 452 322 380 312" fill="none" stroke="#c8483d" stroke-width="20"/><path fill="#c8483d" d="M230 200H392L378 352H244Z"/><ellipse cx="311" cy="200" rx="81" ry="15" fill="#4a2a20"/>
  <path d="M280 170c-14-20 14-30 0-52M326 172c-14-20 14-30 0-52" fill="none" stroke="#fff" stroke-width="6" opacity=".6"/>
</svg>`

export const ancre: Site = {
  '/': `${style}
<h1>À la une</h1>
<article><p>Régate du port : départ samedi à 10 h.</p><small>capitainerie</small></article>
<article><p>Qui a perdu un gant jaune sur la jetée ?</p><small>lili.des.filets</small></article>
`,
  '/oda.quai': `${style}
<h1>Oda, les pieds sur le quai</h1>
<article><p>Enfin en mer ! Téléphone coupé, retour au bureau le 14.</p><small><a href="/timo.grue">timo.grue</a> : Profite, on tient la boutique.</small></article>
<article><p>Ma nouvelle voile est arrivée. Elle est rouge.</p></article>
`,
  '/timo.grue': `${style}
<h1>Timo, vu d’en haut</h1>
<article><p>Premier café de la journée.</p><a class="photo" href="/photo-214" aria-label="Agrandir la photo">${photo}</a></article>
<article><p>Vent fort demain, la grue 2 restera au repos.</p></article>
`,
  '/photo-214': `${style}
<h1>Photo de timo.grue</h1>
${photo}
<p><a href="/timo.grue">Retour au profil</a></p>
`,
}

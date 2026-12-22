import type { Site } from '.'

const style = `<style>
  :root { --accent: #23707f }
  svg { display: block; margin: .4rem 0 1rem }
  svg text { font: 15px ui-monospace, monospace; fill: #1d2342; text-anchor: middle }
  .links { padding: 0; list-style: none; display: grid; grid-template-columns: 1fr 1fr }
</style>`
const svg = (label: string, body: string, height = 70) => `<svg viewBox="0 0 400 ${height}" width="400" role="img" aria-label="${label}">${body}</svg>`
const box = (x: number, text: string, fill = '#d9efec', w = 110) => `<rect x="${x}" y="15" width="${w}" height="40" rx="3" fill="${fill}"/><text x="${x + w / 2}" y="40">${text}</text>`
const arrow = (x1: number, x2: number, y = 35, s = Math.sign(x2 - x1) * 7) => `<path d="M${x1} ${y}H${x2}m${-s} -5l${s} 5l${-s} 5" fill="none" stroke="#1d2342" stroke-width="2"/>`

const CONCEPTS: Record<string, [title: string, html: string]> = {
  ip: ['Adresse IP', `<p>Le numéro d’un appareil sur le réseau. Deux appareils du même réseau n’ont jamais la même.</p>
${svg('Quatre nombres de 0 à 255', ['192', '168', '1', '20'].map((n, i) => box(i * 100, n, i === 3 ? '#ffe7ae' : '#d9efec', 90)).join(''))}
<p>Pour voir la tienne : <code>ip a</code></p>`],
  masque: ['Masque', `<p>Il dit quelle partie de l’adresse désigne le réseau. Avec <code>/24</code>, ce sont les trois premiers nombres.</p>
${svg('192.168.1 désigne le réseau, 20 désigne l’appareil', box(0, '192.168.1', '#d9efec', 200) + box(206, '20', '#ffe7ae', 90) + '<text x="100" y="78">réseau</text><text x="251" y="78">appareil</text>', 86)}`],
  passerelle: ['Passerelle', `<p>La porte de sortie du réseau. C’est souvent le router. Ton poste lui confie tout ce qui part ailleurs.</p>
${svg('Le poste passe par la passerelle pour sortir', box(0, 'poste') + arrow(112, 143) + box(145, 'router', '#ffe7ae') + arrow(257, 288) + box(290, 'ailleurs'))}
<p>Pour la trouver : <code>ip route</code></p>`],
  dns: ['DNS', `<p>L’annuaire du réseau. Il donne l’adresse IP qui correspond à un nom.</p>
${svg('Le DNS traduit un nom en adresse', box(0, 'wiki.example', '#d9efec', 160) + arrow(164, 206) + box(210, '203.0.113.30', '#ffe7ae', 160))}
<p>DNS en panne : les noms échouent, les adresses marchent.</p>`],
  arp: ['ARP', `<p>Il trouve la carte réseau (adresse MAC) qui porte une adresse IP, sur le même réseau.</p>
${svg('Qui a cette adresse IP ? Moi, voici ma MAC', box(0, 'Qui a .1 ?', '#d9efec', 130) + arrow(134, 176) + box(180, 'Moi : 02:4f…', '#ffe7ae', 160))}
<p>Les réponses connues : <code>ip neigh</code></p>`],
  port: ['Port', `<p>Le numéro d’un service sur une machine. L’IP mène à la machine, le port au bon service.</p>
<table><tr><th>22</th><td>SSH, accès à distance</td></tr><tr><th>80</th><td>HTTP, le web</td></tr><tr><th>443</th><td>HTTPS, le web chiffré</td></tr></table>`],
  ping: ['Ping', `<p>Un petit message qui demande : « Tu es là ? »</p>
${svg('Le message part puis revient', box(0, 'poste') + arrow(116, 268, 27) + arrow(268, 116, 45) + box(274, 'serveur', '#ffe7ae'))}
<p>Pas de réponse ? La machine est éteinte, injoignable, ou bloque le ping.</p>`],
}

export const wiki: Site = {
  '/': `${style}
<h1>Wiki réseau</h1>
<ul class="links">
${Object.entries(CONCEPTS).map(([path, [title]]) => `  <li><a href="/${path}">${title}</a></li>`).join('\n')}
</ul>
`,
  ...Object.fromEntries(Object.entries(CONCEPTS).map(([path, [title, html]]) => [`/${path}`, `${style}\n<h1>${title}</h1>\n${html}\n<p><a href="/">Tous les mots</a></p>\n`])),
}

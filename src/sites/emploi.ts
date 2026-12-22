import type { Site } from '.'

const style = `<style>
  :root { --accent: #17604f; background: #eef7f3 }
  h1 { border-left: 8px solid #17604f; padding-left: .7rem }
</style>`

export const emploi: Site = {
  '/': `${style}
<h1>Emplois du port</h1>
<ul>
  <li><a href="/quai9-technicien">Technicien support, Quai 9</a></li>
  <li><a href="/cantine-cuisinier">Cuisinier, cantine du port</a></li>
</ul>
`,
  '/quai9-technicien': `${style}
<h1>Technicien support chez Quai 9</h1>
<p>Tu dépannes les postes et le réseau.</p>
<p>Le plus : tu connais <b>Amarre 3</b>, le logiciel qui ouvre nos portes.</p>
<p><a href="/">Toutes les offres</a></p>
`,
  '/cantine-cuisinier': `${style}
<h1>Cuisinier à la cantine du port</h1>
<p>Service du midi, 80 couverts. Bonne humeur exigée.</p>
<p><a href="/">Toutes les offres</a></p>
`,
}

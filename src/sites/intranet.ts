import type { Site } from '.'

const style = `<style>
  :root { --accent: #a52a22 }
  :root { border-top: 8px solid #eeb436 }
  .news { padding: 0; list-style: none }
  .news li { padding: .6rem 0; border-bottom: 1px solid #d5d9ea }
</style>`

export const intranet: Site = {
  '/': `${style}
<h1>Quai Neuf, côté équipe</h1>
<ul class="news">
  <li><b>Grue 2 à l’arrêt</b> jusqu’à jeudi.</li>
  <li><b>Badges :</b> un badge perdu se signale le jour même.</li>
  <li><b>Café réparé</b> au premier étage.</li>
</ul>
<p><a href="/annuaire">Annuaire</a> · <a href="http://router.quai9.lan/">État du router</a></p>
`,
  '/annuaire': `${style}
<h1>Annuaire</h1>
<table>
  <tr><th>Service</th><th>Poste</th></tr>
  <tr><td>Accueil</td><td>100</td></tr>
  <tr><td>Capitainerie</td><td>110</td></tr>
  <tr><td>Quai et grues</td><td>120</td></tr>
  <tr><td>Informatique</td><td>130</td></tr>
</table>
<p><a href="/">Retour</a></p>
`,
}

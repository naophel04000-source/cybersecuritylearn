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
  '/paie': { status: 403, html: `${style}\n<h1>403 : accès refusé</h1>\n<p>Cette page est réservée à la comptabilité.</p>\n<p><a href="/">Retour</a></p>\n` },
  '/contacts': { status: 302, html: '', to: '/annuaire' },
  '/stock': { status: 500, html: `${style}\n<h1>500 : erreur du serveur</h1>\n<p>Le programme du stock s’est arrêté.</p>\n<p><a href="/">Retour</a></p>\n` },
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

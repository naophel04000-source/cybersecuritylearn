import type { Site } from '.'

const style = `<style>
  :root { --accent: #a52a22; border-top: 14px solid #1d2342 }
  nav { display: flex; gap: 1.2rem; margin-bottom: 1.4rem; font-weight: 700 }
</style>
<nav><a href="/">Quai 9</a><a href="/equipe">Équipe</a><a href="/contact">Contact</a><a href="http://emploi.example/quai9-technicien">On recrute</a></nav>`

/** Le site public de l'entreprise, à ne pas confondre avec l'intranet. */
export const quai9: Site = {
  '/': `${style}
<h1>Quai 9, manutention portuaire</h1>
<p>Trois grues, deux portes, un café toujours chaud. Depuis 2009.</p>
`,
  '/equipe': `${style}
<h1>L’équipe de Quai 9</h1>
<table>
  <tr><td><b>Oda Merrin</b></td><td>Cheffe de quai</td></tr>
  <tr><td><b>Timo Vasse</b></td><td>Grutier</td></tr>
  <tr><td><b>Inès Roch</b></td><td>Informatique</td></tr>
</table>
`,
  '/contact': `${style}
<h1>Contacter Quai 9</h1>
<p>contact@quai9.example<br>Accueil ouvert de 7 h à 18 h.</p>
`,
}

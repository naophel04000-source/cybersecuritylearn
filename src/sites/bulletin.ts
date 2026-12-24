import type { Site } from '.'

/** Un vrai bulletin renvoie vers des CVE publiées. Celles-ci sont inventées, comme le logiciel qu'elles touchent. */
const NOTICES: [id: string, name: string, before: string, score: string, text: string, used: string][] = [
  ['CVE-2026-99009', 'amarre', '3.2.1', '9,8', 'Un inconnu peut lire tous les fichiers du serveur, sans compte.', 'Déjà utilisée par des attaquants'],
  ['CVE-2026-99014', 'nginx', '1.24.0-9', '5,3', 'Une requête mal formée révèle la version du serveur.', 'Aucune attaque connue'],
  ['CVE-2026-99021', 'tzdata', '2026a', '0', 'Pas une faille : nouveaux fuseaux horaires.', 'Sans objet'],
]
export const bulletin: Site = {
  '/': `<style>
  :root { --accent: #a03a34; background: #f3ece4 }
  article { padding: .8rem 0; border-top: 2px solid #1d2342 }
  article h2 { margin: 0 0 .3rem } article p { margin: 0 0 .3rem }
  b { font-size: 1.3rem }
</style>
<h1>Bulletin des failles</h1>
<p>Une faille connue reçoit un numéro : sa CVE. Sa gravité va de 0 à 10.</p>
${NOTICES.map(([id, name, before, score, text, used]) => `<article><h2>${name}, avant ${before}</h2><p>${text}</p><p>Gravité <b>${score}</b> / 10. ${used}.</p><small>${id} (exemple inventé)</small></article>`).join('\n')}
`,
}

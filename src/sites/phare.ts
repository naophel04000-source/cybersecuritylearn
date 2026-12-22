import { SITES, type Site } from '.'

const style = `<style>
  :root { --accent: #a52a22; background: #fff8ec }
  form { display: flex; gap: .5rem; margin-bottom: 1.4rem }
  input { flex: 1; min-width: 0 }
  li small { display: block; color: #4d5478 }
</style>`
const form = `<form action="/recherche">
  <input name="q" aria-label="Recherche" placeholder="ping, marée…" autocomplete="off">
  <button>Chercher</button>
</form>`

/** Texte des pages publiques, sans celui des images : il faut les regarder. Un vrai moteur ne voit pas non plus les pages en .lan. */
const pages = () =>
  Object.entries(SITES).filter(([host]) => host.endsWith('.example') && host !== 'phare.example').flatMap(([host, site]) =>
    Object.entries(site).flatMap(([path, html]) => {
      if (typeof html !== 'string') return []
      const text = html.replace(/<(style|svg)[^]*?<\/\1>|<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
      return [{ url: `http://${host}${path}`, title: html.match(/<h1>(.*?)<\/h1>/)?.[1] ?? host, text }]
    }),
  )

export const phare: Site = {
  '/': `${style}
<svg viewBox="0 0 120 90" width="150" aria-hidden="true"><path d="M60 22L0 2V44Z" fill="#ffd98a"/><path d="M50 88L54 30H72L76 88Z" fill="#c8483d"/><path d="M53 46H73L74 62H52Z" fill="#fff"/><path d="M53 16H73V30H53Z" fill="#1d2342"/><path d="M50 16L63 6L76 16Z" fill="#c8483d"/></svg>
<h1>Phare</h1>
${form}
`,
  // La recherche se fait dans la page : `query` vient du navigateur, et textContent rend la saisie inoffensive.
  '/recherche': () => `${style}
<h1><a href="/">Phare</a></h1>
${form}
<p id="count" role="status"></p>
<ul id="results"></ul>
<script>
  const pages = ${JSON.stringify(pages()).replace(/</g, '\\u003c')}
  const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
  const q = (query.get('q') || '').trim()
  document.querySelector('input').value = q
  const words = plain(q).split(/\\s+/).filter(Boolean)
  const found = words.length ? pages.filter((p) => words.every((w) => plain(p.title + ' ' + p.text).includes(w))) : []
  const rank = (p) => words.some((w) => plain(p.title).includes(w)) ? 0 : 1
  found.sort((a, b) => rank(a) - rank(b))
  document.getElementById('count').textContent = found.length ? 'Pour « ' + q + ' » :' : words.length ? 'Rien pour « ' + q + ' ».' : 'Écris un mot.'
  for (const p of found) {
    const li = document.createElement('li'), a = document.createElement('a'), small = document.createElement('small')
    a.href = p.url
    a.textContent = p.title
    small.textContent = new URL(p.url).host
    li.append(a, small)
    document.getElementById('results').append(li)
  }
</script>
`,
}

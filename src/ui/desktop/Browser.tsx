import { useEffect, useRef, useState } from 'react'
import { request, type Response } from '../../engine/http'
import type { Network } from '../../engine/network'
import { HOST } from '../../sites/amarre'
import { escape } from '../../sites/escape'
import { Icon } from './icons'

const HOME = ''
export type Page = { url: string; res: Response }
export type Guide = { fill?: string; mark?: string }
const BOOKMARKS = [
  { name: 'Intranet', url: 'http://intranet.quai9.lan/' },
  { name: 'Router', url: 'http://router.quai9.lan/' },
  { name: 'Notre site', url: 'http://quai9.example/' },
  { name: 'Phare', url: 'http://phare.example/' },
  { name: 'Météo', url: 'http://meteo.example/' },
  { name: 'Wiki', url: 'http://wiki.example/' },
]

const CSP = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:"
const BASE = `
:root{--accent:#23707f;color:#1d2342;background:#fff;font:17px/1.5 'Atkinson Hyperlegible Next Variable','Atkinson Hyperlegible Next',system-ui,sans-serif}
*{box-sizing:border-box}
body{max-width:44rem;margin:0 auto;padding:1.4rem 1.4rem 2.5rem}
h1{font-size:1.7rem;line-height:1.2;margin:0 0 .8rem;text-wrap:balance}h2{font-size:1.1rem;margin:1.4rem 0 .3rem}p{margin:0 0 .8rem}
a{color:var(--accent);text-underline-offset:3px}ul{padding-left:1.2rem}li{margin:.3rem 0}
code{font-family:'Atkinson Hyperlegible Mono Variable',ui-monospace,monospace;background:#edeff7;padding:.1em .35em;border-radius:4px}
table{border-collapse:collapse;width:100%;margin-bottom:1rem}th,td{text-align:left;padding:.5rem .7rem .5rem 0;border-bottom:1px solid #d5d9ea}
input,button{font:inherit;color:inherit;min-height:44px;padding:.3rem .8rem;border:2px solid #1d2342;border-radius:6px;background:#fff}
button{background:#1d2342;color:#fff;cursor:pointer}svg{max-width:100%;height:auto}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
mark,.hot{background:#f4bf45;color:#1d2342}mark{padding:.1em .15em;border-radius:3px}`
// Sans allow-forms, l'événement submit n'arrive jamais : on écoute le clic du bouton, que la touche Entrée déclenche aussi.
const BRIDGE = `
const send=(m)=>parent.postMessage(m,'*')
addEventListener('focus',()=>send({}))
addEventListener('pointerdown',()=>send({}))
addEventListener('click',(e)=>{
  const a=e.target.closest('a[href]'),form=e.target.closest('button,input[type=submit]')?.form
  if(a&&!a.getAttribute('href').startsWith('#')){e.preventDefault();send({href:a.getAttribute('href')})}
  else if(form){e.preventDefault();send({href:(form.getAttribute('action')||'')+'?'+new URLSearchParams(new FormData(form))})}
})`

/** Démonstration : tape `fill` dans le premier champ et surligne `mark`, y compris dans une page construite par un script. */
const guide = ({ fill, mark }: Guide) => `<script>{
  const {fill,mark}=${JSON.stringify({ fill, mark }).replace(/</g, '\\u003c')}
  const field=document.querySelector('input')
  if(fill&&field){field.value=fill;field.classList.add('hot')}
  const texts=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,(n)=>mark&&!n.parentElement.closest('script,style,svg')&&n.data.includes(mark)?1:2)
  const found=texts.nextNode()
  if(found){
    const range=document.createRange(),at=found.data.indexOf(mark)
    range.setStart(found,at)
    range.setEnd(found,at+mark.length)
    range.surroundContents(document.createElement('mark'))
    document.querySelector('mark').scrollIntoView({block:'center'})
  }
}</script>`

/** `query` : la page lit ses paramètres ici, car l'adresse d'un srcdoc est toujours about:srcdoc. */
function pageOf(html: string, url: string, guide = '') {
  const query = JSON.stringify(url.match(/\?([^#]*)/)?.[1] ?? '').replace(/</g, '\\u003c')
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>${BASE}</style><script>const query=new URLSearchParams(${query})</script>${html}<script>${BRIDGE}</script>${guide}`
}

function toUrl(input: string) {
  const text = input.trim()
  // Comme dans un vrai navigateur : des mots sans point partent vers le moteur de recherche.
  if (/\s/.test(text) || !text.includes('.')) return `http://phare.example/recherche?q=${encodeURIComponent(text)}`
  const url = /^https?:\/\//i.test(text) ? text : `http://${text}`
  return URL.canParse(url) ? new URL(url).href : url
}

const problem = (r: Response, host: string) =>
  r.error === 'dns' ? ['Nom introuvable', `Le DNS ne connaît pas ${host}.`, 'Vérifie l’adresse.']
    : r.error === 'unreachable' ? ['Site injoignable', `${host} ne répond pas.`, 'Le paquet s’est arrêté en route.']
      : r.error === 'timeout' ? ['Délai dépassé', `${host} reste muet.`, 'Un pare-feu bloque peut-être ce port.']
      : ['Connexion refusée', `${host} est là, mais son port ${r.url.startsWith('https') ? 443 : 80} est fermé.`, '']

type Props = { net: Network; device: string; onVisit: (r: Response) => void; onFocus: () => void; pinned: string[]; onPin?: (key: string, title: string) => void; /** Démonstration : page imposée, à la place de la navigation. */ demo?: { page: Page | null } & Guide }

export function Browser({ net, device, onVisit, onFocus, pinned, onPin, demo }: Props) {
  const [own, setNav] = useState({ urls: [HOME], at: 0, load: 0, res: null as Response | null })
  const [typed, setText] = useState('')
  const nav = demo?.page ? { urls: [HOME, demo.page.url], at: 1, load: own.load, res: demo.page.res } : own
  const frame = useRef<HTMLIFrameElement>(null)
  const url = nav.urls[nav.at]!
  const text = demo?.page ? url : typed

  function show(urls: string[], at: number) {
    const next = urls[at]!
    const res = next === HOME ? null : request(net, device, next)
    // Une redirection change l'adresse affichée, comme dans un vrai navigateur.
    if (res?.to) urls = urls.with(at, res.to)
    setNav({ urls, at, load: nav.load + 1, res })
    setText(urls[at]!)
    if (res) onVisit(res)
  }
  const visit = (next: string) => (next === url ? show(nav.urls, nav.at) : show([...nav.urls.slice(0, nav.at + 1), next], nav.at + 1))

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      onFocus()
      const href: unknown = e.data?.href
      if (typeof href !== 'string' || !URL.canParse(href, url)) return
      const target = new URL(href, url)
      if (/^https?:$/.test(target.protocol)) visit(target.href)
    }
    addEventListener('message', listen)
    return () => removeEventListener('message', listen)
  })

  const [title, what, hint] = nav.res?.error ? problem(nav.res, url.replace(/^https?:\/\/|[/?#].*$/g, '')) : []
  const page = url.replace(/^https?:\/\/|[?#].*$/g, '')
  const links = [...(net.server && net.dns?.[HOST] ? [{ name: 'Amarre 3', url: `http://${HOST}/` }] : []), ...BOOKMARKS].map((b) => (
    <button key={b.url} type="button" onClick={() => visit(b.url)}><b>{b.name}</b>{!nav.res && <span>{new URL(b.url).host}</span>}</button>
  ))

  return (
    <div className="d-browser">
      <form className="d-tools" onSubmit={(e) => { e.preventDefault(); if (text.trim()) visit(toUrl(text)) }}>
        <button type="button" aria-label="Page précédente" title="Page précédente" disabled={!nav.at} onClick={() => show(nav.urls, nav.at - 1)}><Icon name="back" /></button>
        <button type="button" aria-label="Page suivante" title="Page suivante" disabled={nav.at === nav.urls.length - 1} onClick={() => show(nav.urls, nav.at + 1)}><Icon name="forward" /></button>
        <button type="button" aria-label="Recharger" title="Recharger" disabled={url === HOME} onClick={() => show(nav.urls, nav.at)}><Icon name="reload" /></button>
        <button type="button" aria-label="Accueil" title="Accueil" onClick={() => visit(HOME)}><Icon name="home" /></button>
        <input data-focus aria-label="Adresse" placeholder="Adresse ou recherche" value={text} autoComplete="off" autoCapitalize="off" autoCorrect="off" enterKeyHint="go" spellCheck={false} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
        {onPin && nav.res?.status === 200 && (
          <button type="button" className="d-pin" aria-label={pinned.includes(page) ? 'Épinglée' : 'Épingler'} disabled={pinned.includes(page)} onClick={() => onPin(page, nav.res!.html.match(/<h1>(.*?)<\/h1>/)?.[1]?.replace(/<[^>]+>/g, '') ?? page)}><Icon name="pin" /><span>{pinned.includes(page) ? 'Épinglée' : 'Épingler'}</span></button>
        )}
      </form>
      {nav.res && <nav className="d-marks" aria-label="Favoris">{links}</nav>}
      {!nav.res ? (
        <div className="d-start">
          <nav aria-label="Favoris">{links}</nav>
          <p>Ce web n’existe que dans le jeu.</p>
        </div>
      ) : title ? (
        <div className="d-error" role="alert"><h2>{title}</h2><p>{what}</p><p>{hint}</p></div>
      ) : (
        <iframe key={nav.load} ref={frame} title={`Page ${url}`} sandbox="allow-scripts" srcDoc={pageOf(nav.res.plain ? `<pre>${escape(nav.res.html)}</pre>` : nav.res.html, url, demo && guide(demo))} />
      )}
    </div>
  )
}

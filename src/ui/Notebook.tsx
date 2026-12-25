import { useState } from 'react'
import type { Chapter } from '../missions/chapters'

/** Sans accents ni majuscules : « regle » trouve « Règle ». */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, '\'').toLowerCase()

/** Le carnet : les bilans des niveaux réussis, à retrouver quand un mot échappe. */
export function Notebook({ chapters, best }: { chapters: Chapter[]; best: Record<string, number> }) {
  const [text, setText] = useState('')
  const words = plain(text).split(/\s+/).filter(Boolean)
  const pages = chapters.map((c) => ({
    title: c.title,
    notes: c.missions.filter((m) => best[m.id]).flatMap((m) => m.recap.map((r) => ({ ...r, from: m.title }))).filter((n) => words.every((w) => plain(`${n.term} ${n.text} ${n.from}`).includes(w))),
  })).filter((p) => p.notes.length)
  const count = pages.reduce((sum, p) => sum + p.notes.length, 0)
  const any = chapters.some((c) => c.missions.some((m) => best[m.id]))
  return (
    <section className="l-bay n-book">
      <h2>{any ? `${count} notion${count > 1 ? 's' : ''}` : 'Carnet vide'}</h2>
      <p>{any ? 'Ce que tes niveaux réussis t’ont appris.' : 'Chaque niveau réussi y ajoute ses notions.'}</p>
      {any && <input type="search" aria-label="Chercher dans le carnet" placeholder="Chercher un mot" value={text} autoComplete="off" onChange={(e) => setText(e.target.value)} />}
      {pages.map((p) => (
        // Une recherche ouvre tout ; sinon, on choisit son chapitre.
        <details key={`${p.title}${words.length > 0}`} open={words.length > 0 || pages.length === 1}>
          <summary>{p.title} <small>{p.notes.length}</small></summary>
          <dl>{p.notes.map((n) => <div key={`${n.from}${n.term}`}><dt>{n.term}</dt><dd>{n.text}</dd></div>)}</dl>
        </details>
      ))}
      {any && !count && <p role="status">Rien sur ce mot. Essaie plus court.</p>}
    </section>
  )
}

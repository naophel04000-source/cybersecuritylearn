import { useEffect, useRef } from 'react'
import type { Mission } from '../engine/mission'
import type { Chapter } from '../missions/chapters'
import './Levels.css'

type Best = Record<string, number>
/** Ouvert : premier du chapitre, déjà réussi, ou juste après un niveau réussi. */
export const isOpen = (all: Mission[], i: number, best: Best) => i === 0 || !!all[i]!.open || !!best[all[i]!.id] || !!best[all[i - 1]!.id]
export const stars = (m: Mission, best: Best) => (best[m.id] ? (best[m.id]! >= m.xp * 0.9 ? 3 : best[m.id]! >= m.xp * 0.65 ? 2 : 1) : 0)

const PLACES = { bureau: 'au petit bureau', entreprise: 'aux trois étages', siege: 'au siège' }
const GRADES = ['Stagiaire IT', 'Technicien', 'Administrateur', 'Défenseur', 'Analyste SOC', 'Enquêteur', 'Architecte cybersécurité']
export function grade(all: Mission[], best: Best) {
  const total = all.reduce((sum, m) => sum + m.xp, 0)
  const xp = all.reduce((sum, m) => sum + Math.min(m.xp, best[m.id] ?? 0), 0)
  // Le dernier grade demande 85 % des XP : quelques indices ne le ferment pas.
  const size = (total * 0.85) / (GRADES.length - 1)
  const at = Math.min(GRADES.length - 1, Math.floor(xp / size))
  return { name: GRADES[at]!, next: GRADES[at + 1], left: Math.ceil(size * (at + 1) - xp), part: at === GRADES.length - 1 ? 1 : xp / size - at }
}

/** Le quai vu de face : un conteneur par niveau, une travée par chapitre. */
export function Levels({ chapters, best, current, onPlay, onClose }: { chapters: Chapter[]; best: Best; current: string; onPlay: (id: string) => void; onClose: () => void }) {
  const all = chapters.flatMap((c) => c.missions)
  const rank = grade(all, best)
  const here = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    here.current?.focus()
    here.current?.scrollIntoView({ block: 'center' })
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <section className="levels" role="dialog" aria-modal="true" aria-label="Carte des niveaux">
      <div className="l-top">
        <h1>{rank.name}</h1>
        <p><progress max={1} value={rank.part} aria-label="Vers le grade suivant" />{rank.next ? `Encore ${rank.left} XP pour devenir ${rank.next}` : 'Dernier grade atteint'}</p>
        <button type="button" onClick={onClose}>Fermer</button>
      </div>
      {chapters.map((c) => {
        const done = c.missions.filter((m) => best[m.id]).length
        return (
          <section key={c.title} className="l-bay">
            <h2>{c.title} <small>{PLACES[c.site]}</small></h2>
            <p>{c.role} <b>{done} / {c.missions.length}</b></p>
            <ol>
              {c.missions.map((m) => {
                const i = all.indexOf(m)
                const n = stars(m, best)
                return (
                  <li key={m.id}>
                    <button ref={m.id === current ? here : undefined} type="button" className="l-box" data-state={n ? 'done' : isOpen(all, i, best) ? 'open' : 'locked'} data-boss={m.boss || undefined} aria-current={m.id === current || undefined} disabled={!isOpen(all, i, best)} onClick={() => (m.id === current && !n ? onClose() : onPlay(m.id))}>
                      <b>{i + 1}</b>
                      <span>{m.title}</span>
                      <small aria-label={n ? `${n} étoiles sur 3` : undefined}>{n ? '★'.repeat(n) + '☆'.repeat(3 - n) : m.boss ? 'Défi' : `${m.xp} XP`}</small>
                    </button>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </section>
  )
}

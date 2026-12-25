import { useEffect, useRef, useState } from 'react'
import type { Mission } from '../engine/mission'
import type { Chapter } from '../missions/chapters'
import './Levels.css'

type Best = Record<string, number>
/** Ouvert : premier du chapitre, déjà réussi, ou juste après un niveau réussi. */
export const isOpen = (all: Mission[], i: number, best: Best) => i === 0 || !!all[i]!.open || !!best[all[i]!.id] || !!best[all[i - 1]!.id]
export const stars = (m: Mission, best: Best) => (best[m.id] ? (best[m.id]! >= m.xp * 0.9 ? 3 : best[m.id]! >= m.xp * 0.65 ? 2 : 1) : 0)

const PLACES = { bureau: 'au petit bureau', entreprise: 'aux trois étages', siege: 'au siège' }
const GRADES = ['Stagiaire IT', 'Technicien', 'Administrateur', 'Défenseur', 'Analyste SOC', 'Enquêteur', 'Architecte cybersécurité', 'Responsable du SOC', 'Responsable de la sécurité']
// Un palier fixe, et non une part du total : ajouter des niveaux ne retire jamais un grade gagné. Le dernier se gagne à 80 % des XP.
const STEP = 1200
export function grade(all: Mission[], best: Best, extra = 0) {
  const xp = extra + all.reduce((sum, m) => sum + Math.min(m.xp, best[m.id] ?? 0), 0)
  const at = Math.min(GRADES.length - 1, Math.floor(xp / STEP))
  return { name: GRADES[at]!, next: GRADES[at + 1], left: STEP * (at + 1) - xp, part: at === GRADES.length - 1 ? 1 : xp / STEP - at }
}

/** Le quai vu de face : un conteneur par niveau, une travée par chapitre. */
export function Levels({ chapters, best, current, onPlay, onAgain }: { chapters: Chapter[]; best: Best; current: string; onPlay: (id: string) => void; /** Reprend le niveau en cours à zéro, s'il est commencé. */ onAgain?: () => void }) {
  const all = chapters.flatMap((c) => c.missions)
  const here = useRef<HTMLButtonElement>(null)
  const [sure, setSure] = useState(false)
  useEffect(() => {
    here.current?.focus()
    here.current?.scrollIntoView({ block: 'center' })
  }, [])
  return (
    <>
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
                    <button ref={m.id === current ? here : undefined} type="button" className="l-box" data-state={n ? 'done' : isOpen(all, i, best) ? 'open' : 'locked'} data-boss={m.boss || undefined} aria-current={m.id === current || undefined} disabled={!isOpen(all, i, best)} onClick={() => onPlay(m.id)}>
                      <b>{i + 1}</b>
                      <span>{m.title.replace(/ (?=[:?!])/g, '\u00a0')}</span>
                      <small aria-label={n ? `${n} étoiles sur 3` : undefined}>{n ? '★'.repeat(n) + '☆'.repeat(3 - n) : m.boss ? 'Défi' : `${m.xp} XP`}</small>
                    </button>
                    {m.id === current && onAgain && <button type="button" className="l-again" onClick={() => (sure ? onAgain() : setSure(true))}>{sure ? 'Tout reprendre à zéro ?' : 'Recommencer'}</button>}
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </>
  )
}

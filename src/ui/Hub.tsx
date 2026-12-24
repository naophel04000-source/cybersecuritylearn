import { useEffect, type ReactNode } from 'react'
import type { Mission } from '../engine/mission'
import { grade } from './Levels'

export type Tab = 'niveaux' | 'jour' | 'defenses'
const TABS: [Tab, string][] = [['niveaux', 'Niveaux'], ['jour', 'Aujourd’hui'], ['defenses', 'Défenses']]

/** Le tableau de l'entreprise : ton grade, puis trois vues. */
export function Hub({ tab, onTab, all, best, extra, onClose, children }: { tab: Tab; onTab: (t: Tab) => void; all: Mission[]; best: Record<string, number>; /** XP gagnés hors des niveaux. */ extra: number; onClose: () => void; children: ReactNode }) {
  const rank = grade(all, best, extra)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  return (
    <section className="levels" role="dialog" aria-modal="true" aria-label="Tableau de l’entreprise">
      <div className="l-top">
        <h1>{rank.name}</h1>
        <p><progress max={1} value={rank.part} aria-label="Vers le grade suivant" />{rank.next ? `Encore ${rank.left} XP pour devenir ${rank.next}` : 'Dernier grade atteint'}</p>
        <button type="button" onClick={onClose}>Fermer</button>
      </div>
      <nav className="l-tabs" aria-label="Vues">{TABS.map(([id, name]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>{name}</button>)}</nav>
      {children}
    </section>
  )
}

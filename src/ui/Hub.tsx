import { useEffect, useState, type ReactNode } from 'react'
import type { Mission } from '../engine/mission'
import { Icon } from './desktop/icons'
import { grade } from './Levels'

export type Tab = 'niveaux' | 'jour' | 'defenses' | 'carnet' | 'reglages'
const TABS: [Tab, string][] = [['niveaux', 'Niveaux'], ['jour', 'Aujourd’hui'], ['defenses', 'Défenses'], ['carnet', 'Carnet'], ['reglages', 'Réglages']]

/** Le tableau de l'entreprise : ton grade, puis cinq vues. */
export function Hub({ tab, onTab, all, best, extra, onClose, children }: { tab: Tab; onTab: (t: Tab) => void; all: Mission[]; best: Record<string, number>; /** XP gagnés hors des niveaux. */ extra: number; onClose: () => void; children: ReactNode }) {
  const rank = grade(all, best, extra)
  /** Ce qui avait le clavier avant l'ouverture : il le retrouve à la fermeture. */
  const [opener] = useState(() => document.activeElement)
  useEffect(() => () => { if (opener instanceof HTMLElement) opener.focus({ preventScroll: true }) }, [opener])
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  })
  return (
    <section className="levels" role="dialog" aria-modal="true" aria-label="Tableau de l’entreprise">
      <div className="l-top">
        <h1>{rank.name}</h1>
        <nav className="l-tabs" aria-label="Vues">{TABS.map(([id, name]) => <button key={id} type="button" aria-label={name} aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>{id === 'reglages' && <Icon name="settings" />}<span>{name}</span></button>)}</nav>
        <button type="button" className="l-close" onClick={onClose}>Fermer</button>
      </div>
      <p className="l-rank"><progress max={1} value={rank.part} aria-label="Vers le grade suivant" />{rank.next ? `Encore ${rank.left} XP pour devenir ${rank.next}` : 'Dernier grade atteint'}</p>
      {children}
    </section>
  )
}

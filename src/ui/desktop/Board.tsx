import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Board as Case, Clue } from '../../engine/mission'
import { Icon } from './icons'

/** `key` : l'adresse d'une page, ou « $ commande ». */
export type Card = { key: string; title: string }
export type Pins = { cards: Card[]; links: Record<string, string> }
type Props = { file: Case; pins: Pins; locked: boolean; onChange: (pins: Pins) => void }

/** Le tableau : à gauche le mail et ses détails, à droite les preuves. Un clic de chaque côté tend un fil. */
export function Board({ file, pins, locked, onChange }: Props) {
  const [held, setHeld] = useState<{ side: 'clue' | 'card'; id: string } | null>(null)
  const [strings, setStrings] = useState<string[]>([])
  const root = useRef<HTMLDivElement>(null)

  // Une fiche épinglée depuis une autre fenêtre se montre, même en bas de pile.
  const count = useRef(pins.cards.length)
  useEffect(() => {
    if (pins.cards.length > count.current) root.current!.scrollTop = root.current!.scrollHeight
    count.current = pins.cards.length
  }, [pins.cards.length])

  useLayoutEffect(() => {
    const el = root.current!
    const draw = () => {
      const box = el.getBoundingClientRect()
      const top = box.top - el.scrollTop
      const end = (selector: string) => el.querySelector(selector)?.getBoundingClientRect()
      setStrings(Object.entries(pins.links).flatMap(([clue, card]) => {
        const a = end(`[data-clue="${clue}"]`)
        const b = end(`[data-card="${CSS.escape(card)}"]`)
        if (!a || !b) return []
        const [x1, y1, x2, y2] = [a.right - box.left - 4, a.top + a.height / 2 - top, b.left - box.left + 9, b.top + b.height / 2 - top]
        return [`M${x1} ${y1}Q${(x1 + x2) / 2} ${Math.max(y1, y2) + 14} ${x2} ${y2}`]
      }))
    }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(el)
    // Le mail reste collé en haut pendant le défilement : les fils suivent.
    el.addEventListener('scroll', draw)
    return () => { watch.disconnect(); el.removeEventListener('scroll', draw) }
  }, [pins])

  function touch(side: 'clue' | 'card', id: string) {
    if (locked) return
    if (!held || held.side === side) return setHeld(held?.id === id ? null : { side, id })
    onChange({ ...pins, links: { ...pins.links, ...(side === 'clue' ? { [id]: held.id } : { [held.id]: id }) } })
    setHeld(null)
  }
  const drop = (key: string) => {
    setHeld(null)
    onChange({ cards: pins.cards.filter((c) => c.key !== key), links: Object.fromEntries(Object.entries(pins.links).filter(([, card]) => card !== key)) })
  }
  const text = (parts: (string | Clue)[]) => parts.map((p, i) => (typeof p === 'string' ? p : (
    <button key={i} type="button" className="b-clue" data-clue={p.id} data-linked={!!pins.links[p.id] || undefined} aria-pressed={held?.id === p.id} onClick={() => touch('clue', p.id)}>{p.text}</button>
  )))

  return (
    <div className="d-board" ref={root} data-focus tabIndex={-1} data-held={held?.side}>
      <section className="b-mail" aria-label="Mail reçu">
        {file.head.map(([name, parts]) => <p key={name}><b>{name}</b> {text(parts)}</p>)}
        <hr />
        {file.body.map((parts, i) => <p key={i}>{text(parts)}</p>)}
      </section>
      <section className="b-cards" aria-label="Preuves épinglées">
        {pins.cards.map((c) => (
          <div key={c.key} className="b-card">
            <button type="button" data-card={c.key} aria-pressed={held?.id === c.key} onClick={() => touch('card', c.key)}><b>{c.title}</b><span>{c.key.startsWith('$') ? 'Terminal' : c.key}</span></button>
            {!locked && <button type="button" className="b-drop" aria-label={`Retirer ${c.title}`} onClick={() => drop(c.key)}><Icon name="close" /></button>}
          </div>
        ))}
        {!locked && <p className="b-help">{!pins.cards.length ? 'Épingle ici ce que tu trouves, depuis le navigateur ou le terminal.' : held ? (held.side === 'card' ? 'Clique maintenant sur le détail qu’elle prouve.' : 'Clique maintenant sur sa preuve.') : 'Clique sur une fiche, puis sur le détail qu’elle prouve.'}</p>}
      </section>
      <svg aria-hidden="true">{strings.map((d) => <path key={d} d={d} />)}</svg>
    </div>
  )
}

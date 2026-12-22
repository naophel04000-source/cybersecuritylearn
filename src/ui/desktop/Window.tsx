import { useRef, type ReactNode } from 'react'
import { Icon, type IconName } from './icons'

export type Rect = { x: number; y: number; w: number; h: number }
export type Size = { w: number; h: number }
const MIN = { w: 300, h: 190 }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max))

/** Garde la fenêtre entière dans l'écran, même après un redimensionnement du navigateur. */
export function fit(r: Rect, screen: Size): Rect {
  const w = Math.min(Math.max(r.w, MIN.w), screen.w)
  const h = Math.min(Math.max(r.h, MIN.h), screen.h)
  return { x: clamp(r.x, 0, screen.w - w), y: clamp(r.y, 0, screen.h - h), w, h }
}

type Props = {
  id: string; title: string; icon: IconName; rect: Rect; screen: Size; z: number
  top: boolean; hidden: boolean; full: boolean; single: boolean
  onRect: (r: Rect) => void; onRaise: () => void; onMin: () => void; onMax: () => void; onClose: () => void
  children: ReactNode
}

export function Window({ id, title, icon, rect, screen, z, top, hidden, full, single, onRect, onRaise, onMin, onMax, onClose, children }: Props) {
  const from = useRef<{ x: number; y: number; rect: Rect } | null>(null)
  const change = (mode: 'move' | 'size', r: Rect, dx: number, dy: number) =>
    onRect(fit(mode === 'move' ? { ...r, x: r.x + dx, y: r.y + dy } : { ...r, w: Math.min(r.w + dx, screen.w - r.x), h: Math.min(r.h + dy, screen.h - r.y) }, screen))

  const handle = (mode: 'move' | 'size') => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button || full) return
      e.currentTarget.setPointerCapture(e.pointerId)
      from.current = { x: e.clientX, y: e.clientY, rect }
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = from.current
      if (f) change(mode, f.rect, e.clientX - f.x, e.clientY - f.y)
    },
    onLostPointerCapture: () => { from.current = null },
    onKeyDown: (e: React.KeyboardEvent) => {
      const [dx, dy] = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key] ?? []
      if (dx === undefined || dy === undefined || full) return
      e.preventDefault()
      change(mode, rect, dx, dy)
    },
  })

  const box = full ? { x: 0, y: 0, ...screen } : rect
  return (
    <section
      className="d-win" data-win={id} data-app={id.split(':')[0]} data-top={top || undefined} data-full={full || undefined} aria-label={title} hidden={hidden}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: z }}
      onPointerDownCapture={onRaise} onFocusCapture={onRaise}
    >
      <div className="d-bar">
        <div className="d-grip" role="button" tabIndex={full ? -1 : 0} aria-label={`Déplacer ${title} avec les flèches`} {...handle('move')} onDoubleClick={single ? undefined : onMax}><Icon name={icon} /><span>{title}</span></div>
        <button type="button" aria-label={`Réduire ${title}`} title="Réduire" onClick={onMin}><Icon name="min" /></button>
        {!single && <button type="button" aria-label={`${full ? 'Restaurer' : 'Agrandir'} ${title}`} title={full ? 'Restaurer' : 'Agrandir'} onClick={onMax}><Icon name={full ? 'restore' : 'max'} /></button>}
        <button type="button" className="d-close" aria-label={`Fermer ${title}`} title="Fermer" onClick={onClose}><Icon name="close" /></button>
      </div>
      <div className="d-body">{children}</div>
      {!full && <div className="d-corner" role="button" tabIndex={0} aria-label={`Redimensionner ${title} avec les flèches`} {...handle('size')} />}
    </section>
  )
}

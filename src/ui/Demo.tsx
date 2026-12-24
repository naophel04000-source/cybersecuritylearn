import { useEffect, useMemo, useRef, useState } from 'react'
import { shell } from '../engine/shell'
import type { SiteId } from '../missions/company'
import { frame, frontOf, type Demo as Script } from '../missions/demo'
import { Board } from './desktop/Board'
import { Desktop } from './desktop/Desktop'
import { Scene, spotStyle } from './Scene'
import { Rich, Table } from './Ticket'
import { GLOSSARY } from '../glossary'

const none = () => {}
/** Sans animation demandée au système, la commande apparaît d'un coup. */
const typedAtStart = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? Infinity : 0)
type Props = { demo: Script; place: SiteId; title: string; onEnd: () => void }

/** Inès fait la démonstration sur un vrai poste, au rythme du joueur. Lui ne touche à rien : son tour vient après. */
export function Demo({ demo, place, title, onEnd }: Props) {
  const [at, setAt] = useState(0)
  const f = useMemo(() => frame(demo, at), [demo, at])
  const { beat, world, machine } = f
  const beats = demo.beats(world)
  const cmd = beat.cmd ?? ''
  /** Lettres déjà tapées ; au-delà de la commande, sa réponse s'affiche. */
  const [typed, setTyped] = useState(typedAtStart)
  const [term, setTerm] = useState<string | null>(null)
  const typing = !!cmd && typed <= cmd.length
  const next = useRef<HTMLButtonElement>(null)

  function go(to: number, now = false) {
    setAt(to)
    setTerm(null)
    setTyped(now ? Infinity : typedAtStart())
  }
  useEffect(() => {
    if (!typing) return
    const timer = setTimeout(() => setTyped(typed + 1), typed === cmd.length ? 450 : typed ? 45 : 700)
    return () => clearTimeout(timer)
  }, [typing, typed, cmd])
  useEffect(() => next.current?.focus({ preventScroll: true }), [])

  const trip = useMemo(() => (f.trip && !typing ? { id: Date.now(), path: f.trip.path, ok: f.trip.ok } : null), [f, typing])
  const plan = (
    <Scene trip={trip} intruder={world.net.devices.some((d) => d.id === 'intrus')} place={place}>
      {[...world.net.devices.map((d) => ({ id: d.id, name: d.name, ip: d.nics[0]!.ip })), { id: 'switch', name: 'Switch', ip: '' }].map(({ id, name, ip }) => {
        const style = spotStyle(place, id)
        return style && <div key={id} className="tag" data-hot={beat.spot === id || undefined} style={style}><span>{name}</span>{ip && <b>{beat.hidden?.includes(id) ? '?' : ip}</b>}</div>
      })}
    </Scene>
  )

  return (
    <section className="demo" data-seat={machine.device} data-typing={typing || undefined} aria-label={`Démonstration : ${title}`}>
      <header>
        <strong>Démonstration : {title}</strong>
        <button type="button" onClick={onEnd}>Passer</button>
      </header>
      <div className="ticket">
        <div className="brief">
          <ol className="steps" aria-label={`Geste ${at + 1}`}>{beats.map((_, i) => <li key={i} data-state={i < at ? 'done' : i === at ? 'now' : 'todo'} />)}</ol>
          <p className="say" aria-live="polite"><b>Inès :</b> <Rich text={beat.say} onTerm={setTerm} /></p>
          {term && <div className="notes"><p>{GLOSSARY[term]}</p></div>}
        </div>
        {beat.table && <Table rows={beat.table} />}
        <div className="actions">
          {at > 0 && <button type="button" onClick={() => go(at - 1, true)}>Retour</button>}
          {/* Un premier clic finit la frappe : personne n'attend une commande déjà comprise. */}
          <button ref={next} type="button" className="main" onClick={() => (typing ? setTyped(Infinity) : f.last ? onEnd() : go(at + 1))}>{f.last ? 'À moi de jouer' : 'Suivant'}</button>
        </div>
      </div>
      <div className="view" inert>
        <Desktop
          key={beat.edit ? `${beat.edit.path}${beat.edit.content}` : 'bureau'} machine={machine} shell={shell} net={world.net} plan={plan} busy={false}
          entries={typing ? f.before : f.after} beside={beats.some((b) => b.visit)} board={demo.board && <Board file={demo.board} pins={f.pins} locked onChange={none} />}
          pinned={f.pins.cards.map((c) => c.key)} onPin={demo.board && none}
          editing={beat.edit && !typing ? beat.edit.path : null} onSave={none} onEditClose={none} onRun={none} onVisit={none} onLeave={none}
          demo={{ typing: typing && !f.secret ? cmd.slice(0, typed) : '', prompt: typing ? f.prompt : undefined, mark: typing ? undefined : beat.mark, fill: beat.fill, page: f.page, front: beat.edit && typing ? 'terminal' : frontOf(beat) }}
        />
      </div>
    </section>
  )
}

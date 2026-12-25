import { Fragment, useEffect, useState } from 'react'
import { HINT_COST, type Mission, type Progress } from '../engine/mission'
import { GLOSSARY } from '../glossary'

/** Sur un téléphone, une longue adresse web tient en se coupant après une barre. */
const breakable = (word: string) => (word.length > 30 ? word.split(/(?<=\w\/)(?=\w)/).map((bit, i) => <Fragment key={i}>{i > 0 && <wbr />}{bit}</Fragment>) : word)

/** `code` devient du code, [terme] un mot cliquable. */
export function Rich({ text, onTerm }: { text: string; onTerm: (term: string) => void }) {
  // Le point qui suit une commande n'en fait pas partie, et une ponctuation ne commence jamais une ligne.
  return text.replace(/`\.$/, '`').replace(/ (?=[:;?!»])|(?<=«) /g, '\u00a0').split(/(`[^`]+`(?:[.,)]|\u00a0[:;?!»])?|\[[^\]]+\])/).map((part, i) => {
    const inner = part.slice(1, -1)
    const [, command, after] = part.match(/^`([^`]+)`(.*)$/) ?? []
    // Une longue commande revient à la ligne entre deux mots, jamais au milieu d'une option comme -a.
    if (command) return <span key={i} className="glue"><code>{command.split(' ').map((word, j) => <Fragment key={j}>{j > 0 && ' '}<span>{breakable(word)}</span></Fragment>)}</code>{after}</span>
    if (part.startsWith('[')) return <button key={i} type="button" className="term" onClick={() => onTerm(inner)}>{inner}</button>
    return part
  })
}

export const Table = ({ rows }: { rows: string[][] }) => (
  <table>
    <thead><tr>{rows[0]!.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
    <tbody>{rows.slice(1).map((row) => <tr key={row[0]}>{row.map((c, i) => (i ? <td key={i}>{c}</td> : <th key={i}>{c}</th>))}</tr>)}</tbody>
  </table>
)

type Props = { mission: Mission; progress: Progress; /** Où il faut être pour jouer cette étape, si on n'y est pas. */ away: string | null; onGo: () => void; /** Jauge de 0 à 100. */ noise?: number; table?: string[][]; error: string | null; canSubmit: boolean; /** Une démonstration prépare cette étape ; `new` tant qu'elle n'a pas été vue. */ demo?: 'new' | 'seen'; onDemo: () => void; onHint: () => void; onAgain: () => void; onSubmit: () => void; onChoose: (value: string) => void; onAnswer: (value: string) => void }

export function Ticket({ mission, progress, away, onGo, noise, table, error, canSubmit, demo, onDemo, onHint, onAgain, onSubmit, onChoose, onAnswer }: Props) {
  const [term, setTerm] = useState<string | null>(null)
  const [folded, setFolded] = useState(false)
  const [value, setValue] = useState('')
  const step = mission.steps[progress.step]!
  useEffect(() => setTerm(null), [error, progress.hints])
  const next = HINT_COST[progress.hints]
  return (
    <section className="ticket" data-folded={folded || undefined} aria-label="Ticket en cours">
      <button type="button" className="fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? 'Ouvrir' : 'Réduire'}</button>
      <div className="brief">
      {mission.steps.length > 1 && <ol className="steps" aria-label={`Étape ${progress.step + 1} sur ${mission.steps.length}`}>
        {mission.steps.map((_, i) => <li key={i} data-state={i < progress.step ? 'done' : i === progress.step ? 'now' : 'todo'} />)}
      </ol>}
      <p className="say"><b>{step.who ?? 'Inès'}</b> <Rich text={step.say} onTerm={setTerm} /></p>
      <h1><Rich text={step.goal} onTerm={setTerm} /></h1>
      </div>
      {table && <Table rows={table} />}
      <div className="reply">
      <div className="notes" aria-live="polite">
        {term && <p>{GLOSSARY[term]}</p>}
        {!term && error && <p className="error"><Rich text={error} onTerm={setTerm} /></p>}
        {!term && progress.hints > 0 && <p><Rich text={step.hints[progress.hints - 1]!} onTerm={setTerm} /></p>}
      </div>
      {noise !== undefined && <p className="noise"><label htmlFor="noise">Bruit : {noise} / 100</label><meter id="noise" min={0} max={100} high={60} value={noise} /></p>}
      {step.options && <div className="options">{step.options.map((o) => <button key={o} type="button" onClick={() => onChoose(o)}>{o.replace(/ (?=[:;?!»])/g, '\u00a0')}</button>)}</div>}
      {step.expects === 'text' && (
        <form className="found" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onAnswer(value) }}>
          <label htmlFor="found">Ta réponse</label>
          <span><input id="found" value={value} autoComplete="off" autoCapitalize="off" autoCorrect="off" enterKeyHint="send" spellCheck={false} onChange={(e) => setValue(e.target.value)} /><button type="submit">Valider</button></span>
        </form>
      )}
      <div className="actions">
        {/* Une erreur sans retour possible : la sortie est ici, pas à chercher dans la carte. */}
        {error?.includes('Recommence le niveau') && <button type="button" className="main" onClick={onAgain}>Recommencer</button>}
        {away && <button type="button" className="main" onClick={onGo}>Aller {away}</button>}
        {step.expects === 'select' && !step.single && <button type="button" className="main" disabled={!canSubmit} onClick={onSubmit}>Valider</button>}
        {step.expects === 'disk' && !away && <button type="button" className="main" disabled={!canSubmit} onClick={onSubmit}>{step.action ?? 'Rejouer l’attaque'}</button>}
        {step.expects === 'case' && <button type="button" className="main" disabled={!canSubmit} onClick={onSubmit}>Conclure (−{step.miss} XP si c’est faux)</button>}
        {demo && <button type="button" className={demo === 'new' ? 'main' : undefined} onClick={onDemo}>{demo === 'new' ? 'Voir la démo' : 'Revoir la démo'}</button>}
        {next && <button type="button" onClick={onHint}>{progress.hints === 2 ? 'Solution' : 'Indice'} (−{next} XP)</button>}
      </div>
      </div>
    </section>
  )
}

import { useEffect, useState } from 'react'
import { HINT_COST, type Mission, type Progress } from '../engine/mission'
import { GLOSSARY } from '../glossary'

/** `code` devient du code, [terme] un mot cliquable. */
function Rich({ text, onTerm }: { text: string; onTerm: (term: string) => void }) {
  return text.split(/(`[^`]+`|\[[^\]]+\])/).map((part, i) => {
    const inner = part.slice(1, -1)
    if (part.startsWith('`')) return <code key={i}>{inner}</code>
    if (part.startsWith('[')) return <button key={i} type="button" className="term" onClick={() => onTerm(inner)}>{inner}</button>
    return part
  })
}

type Props = { mission: Mission; progress: Progress; away: boolean; error: string | null; canSubmit: boolean; onHint: () => void; onSubmit: () => void; onChoose: (value: string) => void }

export function Ticket({ mission, progress, away, error, canSubmit, onHint, onSubmit, onChoose }: Props) {
  const [term, setTerm] = useState<string | null>(null)
  const [folded, setFolded] = useState(false)
  const step = mission.steps[progress.step]!
  useEffect(() => setTerm(null), [error, progress.hints])
  const next = HINT_COST[progress.hints]
  return (
    <section className="ticket" data-folded={folded || undefined} aria-label="Ticket en cours">
      <button type="button" className="fold" aria-expanded={!folded} onClick={() => setFolded(!folded)}>{folded ? 'Ouvrir' : 'Réduire'}</button>
      <ol className="steps" aria-label={`Étape ${progress.step + 1} sur ${mission.steps.length}`}>
        {mission.steps.map((_, i) => <li key={i} data-state={i < progress.step ? 'done' : i === progress.step ? 'now' : 'todo'} />)}
      </ol>
      <p className="say"><b>Inès</b> <Rich text={step.say} onTerm={setTerm} /></p>
      <h1><Rich text={step.goal} onTerm={setTerm} /></h1>
      <div className="notes" aria-live="polite">
        {term && <p>{GLOSSARY[term]}</p>}
        {!term && error && <p className="error">{error}</p>}
        {!term && progress.hints > 0 && <p>{step.hints[progress.hints - 1]}</p>}
      </div>
      {away && <p className="away">Clique sur ton poste pour t’y asseoir.</p>}
      {step.options && <div className="options">{step.options.map((o) => <button key={o} type="button" onClick={() => onChoose(o)}>{o}</button>)}</div>}
      <div className="actions">
        {step.expects === 'select' && !step.single && <button type="button" className="main" disabled={!canSubmit} onClick={onSubmit}>Valider</button>}
        {next && <button type="button" onClick={onHint}>{progress.hints === 2 ? 'Solution' : 'Indice'} (−{next} XP)</button>}
      </div>
    </section>
  )
}

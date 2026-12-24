import { TASKS, type Daily } from '../missions/quotidien'

/** Les trois tâches du jour, comme trois conteneurs à décharger. `level` : le niveau mis de côté pendant une tâche. */
export function Today({ daily, current, level, onPlay, onResume }: { daily: Daily; current?: string; level: string; onPlay: (id: string) => void; onResume: () => void }) {
  const left = daily.picks.length - daily.done.length
  return (
    <section className="l-bay">
      <h2>{!daily.picks.length ? 'Rien à décharger aujourd’hui' : left ? `${left} tâche${left > 1 ? 's' : ''} aujourd’hui` : 'Tout est déchargé'}</h2>
      <p>{!daily.picks.length ? 'Les niveaux réussis aujourd’hui reviendront ici dès demain, sans la commande.' : left ? 'Un geste déjà appris, sans la commande. À toi de t’en souvenir.' : 'Trois autres arrivent demain matin.'}</p>
      <ol className="l-day">
        {daily.picks.map((id) => {
          const task = TASKS.find((t) => t.id === id)!
          const { who = 'Inès', say } = task.steps[0]!
          const done = daily.done.includes(id)
          return (
            <li key={id}>
              <button type="button" className="l-box" data-state={done ? 'done' : 'open'} aria-current={id === current || undefined} disabled={done} onClick={() => onPlay(id)}>
                <b>{who}</b><small>{done ? 'Fait' : `${task.xp} XP`}</small>
                <span>{say.replace(/[`[\]]/g, '').replace(/ (?=[:?!])/g, '\u00a0')}</span>
              </button>
            </li>
          )
        })}
      </ol>
      {current && <button type="button" className="l-back" onClick={onResume}>Reprendre : {level}</button>}
    </section>
  )
}

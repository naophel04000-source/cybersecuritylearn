import type { Mission } from '../engine/mission'
import { THREATS } from '../missions/defenses'
import { isOpen } from './Levels'
import './Defenses.css'

/** Chaque menace descend du large vers le quai. La ligne rouge s'arrête à la première barrière levée. */
export function Defenses({ all, best, onPlay }: { all: Mission[]; best: Record<string, number>; onPlay: (id: string) => void }) {
  const up = THREATS.flatMap((t) => t.walls).filter(([, id]) => best[id]).length
  const count = THREATS.flatMap((t) => t.walls).length
  return (
    <section className="l-bay">
      <h2>{up} barrières levées sur {count}</h2>
      <p>Une barrière, c’est un niveau réussi. Une seule peut céder : il en faut plusieurs.</p>
      <div className="lanes">
        {THREATS.map(({ name, how, walls }) => {
          const first = walls.findIndex(([, id]) => best[id])
          const held = walls.filter(([, id]) => best[id]).length
          return (
            <section key={name} className="lane" data-held={held === walls.length ? 'all' : held ? 'some' : 'none'}>
              <h3>{name}</h3>
              <p>{how}</p>
              <ol>
                {walls.map(([wall, id], i) => {
                  const at = all.findIndex((m) => m.id === id)
                  const open = isOpen(all, at, best)
                  return (
                    <li key={id} data-hit={first < 0 || i <= first || undefined}>
                      <button type="button" data-state={best[id] ? 'up' : open ? 'open' : 'locked'} disabled={!open} title={`Niveau ${at + 1} : ${all[at]!.title}`} onClick={() => onPlay(id)}>
                        <span>{wall}</span><small>{best[id] ? 'Levée' : `Niveau ${at + 1}`}</small>
                      </button>
                    </li>
                  )
                })}
              </ol>
              <strong data-hit={first < 0 || undefined}>{held === walls.length ? 'Bien gardé' : held ? `${held} sur ${walls.length}` : 'Rien ne l’arrête'}</strong>
            </section>
          )
        })}
      </div>
    </section>
  )
}

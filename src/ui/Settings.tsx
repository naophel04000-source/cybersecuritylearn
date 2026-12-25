import { useRef, useState } from 'react'
import { pack, replace, unpack, type Packed } from '../save'

export const ZOOMS = [1, 1.15, 1.3]
const SIZES = ['Normal', 'Grand', 'Très grand']

/** Propose la partie en fichier. Rend le nom du fichier. */
export function download() {
  const name = `quai-neuf-${new Date().toLocaleDateString('sv')}.json`
  const url = URL.createObjectURL(new Blob([pack()], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return name
}

const levels = (best: Record<string, number> = {}) => {
  const n = Object.keys(best).length
  return `${n} niveau${n > 1 ? 'x' : ''} réussi${n > 1 ? 's' : ''}`
}

type Props = { zoom: number; onZoom: (z: number) => void; sound: boolean; onSound: (on: boolean) => void; best: Record<string, number>; /** Écrit sur le disque du navigateur ce qui ne l'est pas encore. */ onKeep: () => void; /** La partie gardée vient de changer : tout relire. */ onRestart: () => void }

export function Settings({ zoom, onZoom, sound, onSound, best, onKeep, onRestart }: Props) {
  const file = useRef<HTMLInputElement>(null)
  const [note, setNote] = useState('')
  /** Ce qui attend un oui : une copie à reprendre, ou l'effacement. */
  const [asking, setAsking] = useState<Packed | 'reset' | null>(null)

  async function read(picked: File | undefined) {
    if (!picked) return
    const packed = unpack(await picked.text())
    setNote(packed ? '' : 'Ce fichier n’est pas une copie de Quai Neuf.')
    setAsking(packed)
  }
  function confirm() {
    replace(asking === 'reset' ? undefined : asking!)
    onRestart()
  }

  return (
    <>
      <section className="l-bay s-row">
        <h2 id="s-sound">Sons</h2>
        <div className="s-set" role="group" aria-labelledby="s-sound">
          {[true, false].map((on) => <button key={`${on}`} type="button" aria-pressed={sound === on} onClick={() => onSound(on)}>{on ? 'Activés' : 'Coupés'}</button>)}
        </div>
      </section>
      <section className="l-bay s-row">
        <h2 id="s-size">Taille du texte</h2>
        <div className="s-set" role="group" aria-labelledby="s-size">
          {ZOOMS.map((z, i) => <button key={z} type="button" aria-pressed={zoom === z} onClick={() => onZoom(z)}>{SIZES[i]}</button>)}
        </div>
      </section>
      <section className="l-bay s-row">
        <h2>Ta partie</h2>
        <p>Elle vit dans ce navigateur : vider ses données l’efface. Une copie te suit sur un autre appareil.</p>
        {asking ? (
          <div className="s-ask" role="alert">
            <p>{asking === 'reset' ? `Tout effacer ? Tu perdrais ${levels(best)}.` : `Copie${asking.date && ` du ${new Date(`${asking.date}T12:00`).toLocaleDateString('fr-FR')}`} : ${levels(asking.save.best)}. Elle remplacera ta partie, qui en a ${Object.keys(best).length}.`}</p>
            <div className="s-set">
              <button type="button" className="s-main" onClick={confirm}>{asking === 'reset' ? 'Tout effacer' : 'Reprendre cette copie'}</button>
              <button type="button" onClick={() => setAsking(null)}>Annuler</button>
            </div>
          </div>
        ) : (
          <div className="s-set">
            <button type="button" onClick={() => { onKeep(); setNote(`Copie téléchargée : ${download()}`) }}>Télécharger une copie</button>
            <button type="button" onClick={() => file.current!.click()}>Reprendre une copie</button>
            <button type="button" onClick={() => { setNote(''); setAsking('reset') }}>Repartir de zéro</button>
          </div>
        )}
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Copie à reprendre" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = '' }} />
        <p role="status">{note}</p>
      </section>
    </>
  )
}

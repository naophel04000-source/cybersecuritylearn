import { useState } from 'react'
import type { Machine, Shell } from '../../engine/machine'
import { lookup } from './Files'

type Props = { machine: Machine; shell: Shell; path: string; asking: boolean; onDirty: (dirty: boolean) => void; onClose: () => void }

export function Editor({ machine, shell, path, asking, onDirty, onClose }: Props) {
  const [saved, setSaved] = useState(() => shell.readFile(machine, path))
  const [refused] = useState(() => {
    const node = lookup(machine.root, path)
    return node?.type === 'dir' ? 'C’est un dossier.' : node && saved === null ? 'Permission refusée.' : null
  })
  const [text, setText] = useState(saved ?? '')
  const [status, setStatus] = useState<{ text: string; error?: boolean }>({ text: saved === null ? 'Nouveau fichier' : '' })

  function save() {
    const error = shell.writeFile(machine, path, text)
    setStatus(error ? { text: error, error: true } : { text: 'Enregistré' })
    if (error) return false
    setSaved(text)
    onDirty(false)
    return true
  }

  if (refused) return <p className="d-empty" role="alert">{refused}</p>
  return (
    <form
      className="d-editor"
      onSubmit={(e) => { e.preventDefault(); save() }}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 's') return
        e.preventDefault()
        save()
      }}
    >
      <textarea data-focus aria-label={path} value={text} spellCheck={false} wrap="off" onChange={(e) => { setText(e.target.value); setStatus({ text: '' }); onDirty(e.target.value !== (saved ?? '')) }} />
      <div className="d-foot">
        <p role="status" data-error={status.error}>{status.text || (asking ? 'Enregistrer avant de fermer ?' : path)}</p>
        {asking && <button type="button" onClick={onClose}>Ne pas enregistrer</button>}
        <button type={asking ? 'button' : 'submit'} className="d-main" onClick={asking ? () => save() && onClose() : undefined}>Enregistrer</button>
      </div>
    </form>
  )
}

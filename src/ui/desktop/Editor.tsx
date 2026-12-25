import { useState } from 'react'
import type { Machine, Shell } from '../../engine/machine'
import { lookup } from './Files'

type Props = { machine: Machine; shell: Shell; path: string; asking: boolean; onSave: () => void; onDirty: (dirty: boolean) => void; onClose: () => void; onQuit: () => void }

export function Editor({ machine, shell, path, asking, onSave, onDirty, onClose, onQuit }: Props) {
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
    onSave()
    return true
  }

  if (refused) return <p className="d-empty" role="alert">{refused}</p>
  return (
    <form
      className="d-editor"
      onSubmit={(e) => { e.preventDefault(); save() }}
      onKeyDown={(e) => {
        const key = e.key.toLowerCase()
        const area = e.target as HTMLTextAreaElement
        // Ctrl+X quitte comme nano, sauf si du texte est sélectionné : là, il coupe.
        const quit = key === 'x' && area.selectionStart === area.selectionEnd
        if (!(e.ctrlKey || e.metaKey) || !(quit || key === 's' || key === 'o')) return
        e.preventDefault()
        if (quit) onQuit()
        else save()
      }}
    >
      <textarea data-focus aria-label={path} value={text} autoCapitalize="off" autoCorrect="off" spellCheck={false} wrap="off" onChange={(e) => { setText(e.target.value); setStatus({ text: '' }); onDirty(e.target.value !== (saved ?? '')) }} />
      <div className="d-foot">
        <p role="status" data-error={status.error}>{status.text || (asking ? 'Enregistrer avant de fermer ?' : path)}</p>
        {asking && <button type="button" onClick={onClose}>Ne pas enregistrer</button>}
        <button type={asking ? 'button' : 'submit'} className="d-main" onClick={asking ? () => save() && onClose() : undefined}>Enregistrer</button>
      </div>
    </form>
  )
}

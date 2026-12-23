import { useState } from 'react'
import type { FileNode, Machine } from '../../engine/machine'
import { Icon } from './icons'

export const lookup = (root: FileNode, path: string) =>
  path.split('/').filter(Boolean).reduce<FileNode | undefined>((n, name) => (n?.type === 'dir' && Object.hasOwn(n.entries, name) ? n.entries[name] : undefined), root)

const canList = (node: FileNode, user: string) => user === 'root' || !!((node.owner === user ? node.mode >> 6 : node.mode) & 4)

export function Files({ machine, onOpen }: { machine: Machine; onOpen: (path: string) => void }) {
  const [path, setPath] = useState(machine.home)
  const [hidden, setHidden] = useState(false)
  const node = lookup(machine.root, path)
  const open = node?.type === 'dir' && canList(node, machine.user)
  const list = open
    ? Object.entries(node.entries).filter(([name]) => hidden || !name.startsWith('.')).sort(([a, x], [b, y]) => x.type.localeCompare(y.type) || a.localeCompare(b, 'fr'))
    : []

  return (
    <div className="d-files">
      <div className="d-tools">
        <button type="button" aria-label="Dossier parent" title="Dossier parent" disabled={path === '/'} onClick={() => setPath(path.replace(/\/[^/]*$/, '') || '/')}><Icon name="up" /></button>
        <button type="button" data-focus aria-label="Dossier personnel" title="Dossier personnel" onClick={() => setPath(machine.home)}><Icon name="home" /></button>
        <output aria-label="Dossier ouvert">{path}</output>
        <button type="button" className="d-toggle" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>Cachés</button>
      </div>
      {list.length > 0 && (
        <ul>
          {list.map(([name, item]) => (
            <li key={name}>
              {/* Un double-clic compte pour un : le second tomberait sur le dossier suivant. */}
              <button type="button" data-kind={item.type} onClick={(e) => e.detail < 2 && (item.type === 'dir' ? setPath : onOpen)(`${path === '/' ? '' : path}/${name}`)}>
                <Icon name={item.type === 'dir' ? 'files' : 'edit'} /><span>{name}</span><small>{item.owner}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!list.length && <p className="d-empty">{!node ? 'Ce dossier n’existe plus.' : open ? 'Dossier vide.' : 'Permission refusée.'}</p>}
    </div>
  )
}

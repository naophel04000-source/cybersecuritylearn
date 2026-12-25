import { useEffect, useRef, useState } from 'react'
import type { Machine, Shell } from '../../engine/machine'
import { Icon } from './icons'
import type { Line } from '../../engine/terminal'

export type Entry = Line & { prompt?: boolean }
type Props = { machine: Machine; shell: Shell; entries: Entry[]; mark?: string; busy: boolean; pinned: string[]; onRun: (cmd: string) => void; onPin?: (key: string, title: string) => void; /** Démonstration : commande en cours de frappe, et bout de texte à lire. */ demo?: { typing: string; prompt?: string; mark?: string } }

export function TerminalWindow({ machine, shell, entries, mark, busy, pinned, onRun, onPin, demo }: Props) {
  const [value, setValue] = useState('')
  /** Nombre de commandes remontées dans l'historique. */
  const [back, setBack] = useState(0)
  const [options, setOptions] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)

  const toEnd = () => {
    log.current!.scrollTop = log.current!.scrollHeight
    log.current!.querySelector('mark')?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(toEnd, [entries, options, demo?.mark])
  useEffect(() => {
    // Couvre aussi le retour d'une fenêtre réduite, dont la hauteur était nulle.
    const watch = new ResizeObserver(toEnd)
    watch.observe(log.current!)
    return () => watch.disconnect()
  }, [])

  // Après une sélection à la souris, la frappe revient au terminal comme dans un vrai.
  useEffect(() => {
    const type = (e: KeyboardEvent) => {
      if (document.activeElement === document.body && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && input.current?.offsetParent) input.current.focus({ preventScroll: true })
    }
    addEventListener('keydown', type)
    return () => removeEventListener('keydown', type)
  }, [])

  /** Un téléphone, ou un Mac réglé en français, remplace les guillemets droits et les tirets doubles par de plus jolis, que bash ne connaît pas. */
  const edit = (text: string, depth = 0) => {
    setValue(text.replace(/“([^”]*)”/g, '"$1"').replace(/«\s*([^»]*?)\s*»/g, '"$1"').replace(/‘([^’]*)’/g, "'$1'").replace(/—/g, '--').replace(/\u00a0/g, ' '))
    setBack(depth)
    setOptions([])
  }

  function recall(step: 1 | -1) {
    const depth = Math.max(0, Math.min(machine.history.length, back + step))
    edit(machine.history.at(-depth || machine.history.length) ?? '', depth)
  }
  function complete() {
    if (!value || shell.secret(machine)) return
    const found = shell.complete(machine, value)
    edit(found.value)
    setOptions(found.options.length > 1 ? found.options : [])
  }
  /** Abandonne la ligne, ou la question en cours (mot de passe, oui ou non). */
  function interrupt() {
    if (busy) return
    onRun(`${shell.secret(machine) ? '' : value}^C`)
    edit('')
  }
  function insert(text: string) {
    const { selectionStart: from, selectionEnd: to } = input.current!
    edit(value.slice(0, from ?? value.length) + text + value.slice(to ?? value.length))
    requestAnimationFrame(() => input.current?.setSelectionRange((from ?? value.length) + text.length, (from ?? value.length) + text.length))
  }
  /** Les touches qui manquent au clavier d'un téléphone. */
  const keys: [string, string, () => void][] = [
    ['Tab', 'compléter', complete],
    ['↑', 'commande précédente', () => recall(1)],
    ['↓', 'commande suivante', () => recall(-1)],
    ...['-', '/', '|', '~'].map((k): [string, string, () => void] => [k, 'taper ce signe', () => insert(k)]),
    ['^C', 'abandonner la ligne', interrupt],
  ]

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      recall(e.key === 'ArrowUp' ? 1 : -1)
    } else if (e.key === 'Tab' && !e.shiftKey && value && !shell.secret(machine)) {
      e.preventDefault()
      complete()
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault()
      if (!busy) onRun('clear')
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && e.currentTarget.selectionStart === e.currentTarget.selectionEnd && !getSelection()?.toString()) {
      e.preventDefault()
      interrupt()
    }
  }

  const last = machine.history.at(-1)?.replace(/\s+/g, ' ')
  const key = `$ ${last?.toLowerCase()}`
  /** La dernière ligne qui contient le bout à lire : c'est celle dont on parle. */
  const lit = demo?.mark ? entries.findLastIndex((e) => !e.prompt && e.text.includes(demo.mark!)) : -1

  return (
    <div className="d-term">
    <div className="log" ref={log} role="log" onClick={() => !getSelection()?.toString() && input.current?.focus({ preventScroll: true })}>
      {entries.map((e, i) => (
        <pre key={i} data-tone={e.tone} data-prompt={e.prompt || undefined} className={e.mark && e.mark === mark ? 'marked' : undefined}>{i === lit ? <>{e.text.slice(0, e.text.indexOf(demo!.mark!))}<mark>{demo!.mark}</mark>{e.text.slice(e.text.indexOf(demo!.mark!) + demo!.mark!.length)}</> : e.text}</pre>
      ))}
      <form
        data-busy={busy || undefined}
        onSubmit={(e) => {
          e.preventDefault()
          if (busy) return
          edit('')
          onRun(value)
        }}
      >
        <label htmlFor="cmd">{demo?.prompt ?? shell.prompt(machine)}</label>
        {demo ? <span className="typed">{demo.typing}</span> : <input id="cmd" ref={input} type={shell.secret(machine) ? 'password' : 'text'} data-secret={shell.secret(machine) || undefined} data-focus value={value} autoComplete="off" autoCapitalize="off" autoCorrect="off" enterKeyHint="send" spellCheck={false} onChange={(e) => edit(e.target.value)} onKeyDown={onKeyDown} />}
      </form>
      {options.length > 0 && <pre className="d-options">{options.join('   ')}</pre>}
    </div>
    {!demo && (
      <div className="d-keys" role="toolbar" aria-label="Touches du terminal">
        {/* Sans cela, toucher un bouton refermerait le clavier. */}
        {keys.map(([key, name, press]) => <button key={key} type="button" aria-label={`${key} : ${name}`} onPointerDown={(e) => e.preventDefault()} onClick={() => { input.current!.focus({ preventScroll: true }); press() }}>{key}</button>)}
      </div>
    )}
    {onPin && last && <button type="button" className="d-pin" disabled={pinned.includes(key)} onClick={() => { onPin(key, last); input.current?.focus({ preventScroll: true }) }}><Icon name="pin" />{pinned.includes(key) ? 'Commande épinglée' : 'Épingler la dernière commande'}</button>}
    </div>
  )
}

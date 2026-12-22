import { useEffect, useRef, useState } from 'react'
import { COMMANDS, type Line } from '../engine/terminal'

export type Entry = Line & { prompt?: boolean }

export function Terminal({ entries, mark, busy, onRun }: { entries: Entry[]; mark?: string; busy: boolean; onRun: (cmd: string) => void }) {
  const [value, setValue] = useState('')
  const [past, setPast] = useState<string[]>([])
  const [at, setAt] = useState(0)
  const [big, setBig] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const log = useRef<HTMLDivElement>(null)

  useEffect(() => input.current?.focus({ preventScroll: true }), [])
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [entries, big])

  const recall = (step: number) => {
    const next = Math.max(0, Math.min(past.length, at + step))
    setAt(next)
    setValue(past[next] ?? '')
  }

  return (
    <section className={big ? 'terminal big' : 'terminal'} aria-label="Terminal" onClick={() => !getSelection()?.toString() && input.current?.focus({ preventScroll: true })}>
      <button type="button" className="grow" onClick={() => setBig(!big)}>{big ? 'Réduire' : 'Agrandir'}</button>
      <div className="log" ref={log} role="log">
        {entries.map((e, i) => (
          <pre key={i} data-tone={e.tone} data-prompt={e.prompt || undefined} className={e.mark && e.mark === mark ? 'marked' : undefined}>{e.text}</pre>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (busy) return
            if (value.trim()) setPast([...past, value])
            setAt(past.length + (value.trim() ? 1 : 0))
            setValue('')
            onRun(value)
          }}
        >
          <label htmlFor="cmd">tech@quai9:~$</label>
          <input
            id="cmd" ref={input} value={value} autoComplete="off" autoCapitalize="off" spellCheck={false}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                e.preventDefault()
                recall(e.key === 'ArrowUp' ? -1 : 1)
              }
              const match = value && COMMANDS.find((c) => c.startsWith(value) && c !== value)
              if (e.key === 'Tab' && !e.shiftKey && match) {
                e.preventDefault()
                setValue(match)
              }
            }}
          />
        </form>
      </div>
    </section>
  )
}

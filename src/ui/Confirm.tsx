import { useEffect } from 'react'
import { create } from 'zustand'
import { useDialog } from '../a11y'

interface Ask {
  title: string
  body?: string
  yes: string
  /** Label for the other choice (default Cancel). */
  no?: string
  danger?: boolean
  resolve: (ok: boolean) => void
}

const useAsk = create<{ ask: Ask | null }>(() => ({ ask: null }))

/** In-app replacement for window.confirm, styled like the rest of the house. */
export function confirmDialog(opts: Omit<Ask, 'resolve'>) {
  return new Promise<boolean>((resolve) => useAsk.setState({ ask: { ...opts, resolve } }))
}

export function ConfirmDialog() {
  const ask = useAsk((s) => s.ask)
  const dialog = useDialog<HTMLDivElement>({ on: !!ask })

  useEffect(() => {
    if (!ask) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopImmediatePropagation() // don't also close the memory panel underneath
      close(false)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })

  if (!ask) return null
  function close(ok: boolean) {
    ask!.resolve(ok)
    useAsk.setState({ ask: null })
  }

  return (
    <div className="modal-backdrop confirm" onClick={() => close(false)}>
      <div ref={dialog} className="modal small" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="confirm-title">{ask.title}</h2>
        {ask.body && <p className="muted">{ask.body}</p>}
        <div className="modal-actions">
          <button className="ghost" onClick={() => close(false)}>
            {ask.no ?? 'Cancel'}
          </button>
          <button className={ask.danger ? 'danger-fill' : ''} autoFocus onClick={() => close(true)}>
            {ask.yes}
          </button>
        </div>
      </div>
    </div>
  )
}

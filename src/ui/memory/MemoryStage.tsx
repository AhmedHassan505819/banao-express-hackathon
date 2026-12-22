import { Lock, X } from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useDialog } from '../../a11y'
import { LockDialog } from '../locks/LockDialog'
import { VISIT } from '../../visit'
import { closeInspect } from '../../inspect'
import { BOX_STYLES, isLocked, isSealed, KIND_INFO, type Memory } from '../../memories'
import { useStore } from '../../store'
import { useNow } from '../../useNow'
import { confirmDialog } from '../Confirm'
import { KIND_ICON } from '../icons'
import './stage.css'

/**
 * The close-up for one memory: the room stays softly visible behind, the memory's own interaction
 * fills the middle, and its name, colour and the carry / delete actions frame it.
 */
const NUDGE = {
  friends: "All in? Lock it so it only opens when your friends agree you're ready.",
  burn: 'Said what you needed to? Set it to burn after one last read.',
  riddle: 'Lock it behind a question only the right person can answer.',
} as const

export function MemoryStage({ m, children, meta, wide = false }: { m: Memory; children: ReactNode; meta?: ReactNode; wide?: boolean }) {
  const info = KIND_INFO[m.kind]
  const Icon = KIND_ICON[m.kind]
  const kindName = m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].name : info.name
  const now = useNow(1000, isSealed(m))
  const locked = isLocked(m, now)
  const [locking, setLocking] = useState(false)
  const dialog = useDialog<HTMLDivElement>()

  const remove = async () => {
    const ok = await confirmDialog({ title: `Delete "${m.title}"?`, body: "Everything inside it goes too. This can't be undone.", yes: 'Delete', danger: true })
    if (ok) closeInspect(() => useStore.getState().remove(m.id))
  }

  return (
    <div ref={dialog} className={`stage${wide ? ' wide' : ''}`} style={{ '--mem': m.color } as CSSProperties} role="dialog" aria-modal="true" aria-label={m.title}>
      <header className="stage-head">
        <div className="stage-title">
          <span className="stage-kind">
            <Icon size={15} strokeWidth={2} aria-hidden /> {kindName}
            {meta && <span className="stage-meta">· {meta}</span>}
          </span>
          <input
            className="title-input"
            value={m.title}
            maxLength={60}
            aria-label="Name"
            readOnly={!!VISIT}
            onChange={(e) => useStore.getState().update(m.id, { title: e.target.value })}
          />
        </div>
        <div className="swatches small" aria-label="Colour">
          {info.colors.map((c) => (
            <button key={c} className={c === m.color ? 'on' : ''} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => useStore.getState().update(m.id, { color: c })} />
          ))}
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => closeInspect()}>
          <X size={16} strokeWidth={2.5} />
        </button>
      </header>

      <div className="stage-body">{children}</div>

      {m.intent && !m.vault && m.things.length > 0 && !VISIT && (
        <div className="lock-nudge" role="note">
          <span>{NUDGE[m.intent]}</span>
          <button onClick={() => setLocking(true)}>
            <Lock size={15} strokeWidth={2.25} aria-hidden /> Lock it
          </button>
        </div>
      )}
      <footer className="stage-foot">
        <button className="ghost" onClick={() => closeInspect(() => useStore.getState().grab(m.id))}>
          Carry it somewhere else
        </button>
        {!m.vault && !isSealed(m) && m.kind !== 'capsule' && (
          <button className="ghost" onClick={() => setLocking(true)}>
            <Lock size={15} strokeWidth={2.25} aria-hidden /> Lock it
          </button>
        )}
        {!locked && (
          <button className="ghost danger" onClick={remove}>
            Delete
          </button>
        )}
      </footer>
      {locking && <LockDialog m={m} onClose={() => setLocking(false)} onLocked={() => setLocking(false)} />}
    </div>
  )
}

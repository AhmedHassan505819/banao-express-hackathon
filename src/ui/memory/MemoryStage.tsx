import { X } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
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
export function MemoryStage({ m, children, meta, wide = false }: { m: Memory; children: ReactNode; meta?: ReactNode; wide?: boolean }) {
  const info = KIND_INFO[m.kind]
  const Icon = KIND_ICON[m.kind]
  const kindName = m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].name : info.name
  const now = useNow(1000, isSealed(m))
  const locked = isLocked(m, now)

  const remove = async () => {
    const ok = await confirmDialog({ title: `Delete "${m.title}"?`, body: "Everything inside it goes too. This can't be undone.", yes: 'Delete', danger: true })
    if (ok) closeInspect(() => useStore.getState().remove(m.id))
  }

  return (
    <div className={`stage${wide ? ' wide' : ''}`} style={{ '--mem': m.color } as CSSProperties} role="dialog" aria-label={m.title}>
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

      <footer className="stage-foot">
        <button className="ghost" onClick={() => closeInspect(() => useStore.getState().grab(m.id))}>
          Carry it somewhere else
        </button>
        {!locked && (
          <button className="ghost danger" onClick={remove}>
            Delete
          </button>
        )}
      </footer>
    </div>
  )
}

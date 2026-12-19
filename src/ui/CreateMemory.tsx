import { useEffect, useState } from 'react'
import { KIND_INFO, type MemoryKind } from '../memories'
import { useStore } from '../store'

const KINDS: MemoryKind[] = ['box', 'diary', 'capsule', 'frame']

export function CreateMemory() {
  const phase = useStore((s) => s.phase)
  const holding = useStore((s) => !!s.held)
  const [open, setOpen] = useState(false)
  if (phase === 'inspecting') return null

  return (
    <>
      <button
        className="fab"
        disabled={holding || phase !== 'idle'}
        title={holding ? 'Put down what you are carrying first' : undefined}
        onClick={() => setOpen(true)}
      >
        <span aria-hidden>＋</span> New memory
      </button>
      {open && <CreateDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<MemoryKind>('box')
  const [title, setTitle] = useState('')
  const [color, setColor] = useState(KIND_INFO.box.colors[0])
  const info = KIND_INFO[kind]

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const create = () => {
    useStore.getState().create(kind, title, color)
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="create-title">Keep a new memory</h2>
        <div className="kinds">
          {KINDS.map((k) => (
            <button
              key={k}
              className={`kind-card ${k === kind ? 'on' : ''}`}
              onClick={() => {
                setKind(k)
                setColor(KIND_INFO[k].colors[0])
              }}
            >
              <span className="kind-icon" aria-hidden>
                {KIND_INFO[k].icon}
              </span>
              <b>{KIND_INFO[k].name}</b>
              <small>{KIND_INFO[k].blurb}</small>
            </button>
          ))}
        </div>

        <label className="field">
          <span>Name it</span>
          <input
            autoFocus
            value={title}
            maxLength={60}
            placeholder={info.placeholder}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && create()}
          />
        </label>

        <div className="field">
          <span>Colour</span>
          <div className="swatches">
            {info.colors.map((c) => (
              <button key={c} className={c === color ? 'on' : ''} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => setColor(c)} />
            ))}
          </div>
        </div>

        <div className="modal-actions">
          <button className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button onClick={create}>Create and carry it</button>
        </div>
      </div>
    </div>
  )
}

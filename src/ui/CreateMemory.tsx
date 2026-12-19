import { Gift, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BOX_STYLES, boxImage, KIND_INFO, type BoxStyle, type MemoryKind } from '../memories'
import { useStore } from '../store'
import { KIND_ICON } from './icons'

const KINDS: MemoryKind[] = ['box', 'diary', 'capsule', 'frame', 'jar']
const STYLES = Object.keys(BOX_STYLES) as BoxStyle[]

export function CreateMemory() {
  const phase = useStore((s) => s.phase)
  const holding = useStore((s) => !!s.held)
  const planOpen = useStore((s) => s.plan !== 'closed')
  const [open, setOpen] = useState(false)
  if (phase === 'inspecting' || planOpen) return null

  return (
    <>
      <button
        className="fab"
        disabled={holding || phase !== 'idle'}
        title={holding ? 'Put down what you are carrying first' : undefined}
        onClick={() => setOpen(true)}
      >
        <Plus size={18} strokeWidth={2.5} aria-hidden /> New memory
      </button>
      {open && <CreateDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<MemoryKind>('box')
  const [style, setStyle] = useState<BoxStyle>('gift')
  const [title, setTitle] = useState('')
  const [color, setColor] = useState(KIND_INFO.box.colors[0])
  const info = KIND_INFO[kind]
  const colors = kind === 'box' && !info.colors.includes(BOX_STYLES[style].color) ? [BOX_STYLES[style].color, ...info.colors.slice(0, 4)] : info.colors

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const create = () => {
    useStore.getState().create(kind, title, color, kind === 'box' ? style : undefined)
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="create-title">Keep a new memory</h2>
        <div className="kinds">
          {KINDS.map((k) => {
            const Icon = KIND_ICON[k]
            return (
              <button
                key={k}
                className={`kind-card ${k === kind ? 'on' : ''}`}
                aria-pressed={k === kind}
                onClick={() => {
                  setKind(k)
                  setColor(k === 'box' ? BOX_STYLES[style].color : KIND_INFO[k].colors[0])
                }}
              >
                <span className="kind-icon" aria-hidden>
                  <Icon size={22} strokeWidth={2} />
                </span>
                <b>{KIND_INFO[k].name}</b>
                <small>{KIND_INFO[k].blurb}</small>
              </button>
            )
          })}
        </div>

        {kind === 'box' && (
          <div className="field">
            <span>Which box?</span>
            <div className="styles">
              {STYLES.map((s) => (
                <button
                  key={s}
                  className={`style-card ${s === style ? 'on' : ''}`}
                  aria-pressed={s === style}
                  onClick={() => {
                    setStyle(s)
                    setColor(BOX_STYLES[s].color)
                  }}
                >
                  {BOX_STYLES[s].image ? (
                    <img src={boxImage(BOX_STYLES[s].image!)} alt="" />
                  ) : (
                    <span className="style-icon" aria-hidden>
                      <Gift size={30} strokeWidth={1.75} />
                    </span>
                  )}
                  <small>{BOX_STYLES[s].name}</small>
                </button>
              ))}
            </div>
          </div>
        )}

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
            {colors.map((c) => (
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

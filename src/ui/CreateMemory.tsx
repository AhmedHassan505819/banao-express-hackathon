import { Flame, Gift, KeyRound, LockOpen, Plus, Users, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { BOX_STYLES, boxImage, KIND_INFO, type BoxStyle, type MemoryKind, type VaultKind } from '../memories'
import { useDialog } from '../a11y'
import { useStore } from '../store'
import { KIND_ICON } from './icons'

const KINDS: MemoryKind[] = ['box', 'diary', 'capsule', 'frame', 'jar']

/** Ready-made ideas: a kind, a name, and sometimes the lock it's meant to end up behind. */
const IDEAS: { label: string; kind: MemoryKind; style?: BoxStyle; title: string; color: string; intent?: VaultKind }[] = [
  { label: 'Things from my ex', kind: 'box', style: 'shoebox', title: 'Things from my ex', color: '#8f7a9e', intent: 'friends' },
  { label: 'Unsent letter', kind: 'diary', title: 'The letter I never sent', color: '#d98c8c', intent: 'burn' },
  { label: 'Our secret', kind: 'box', style: 'tin', title: 'Our secret', color: '#6f9fb8', intent: 'riddle' },
  { label: 'Inside jokes', kind: 'jar', title: 'Inside jokes', color: '#f2c45a' },
  { label: 'Dear future me', kind: 'capsule', title: 'Dear future me', color: '#7fb59a' },
  { label: 'Best day this year', kind: 'frame', title: 'Best day this year', color: '#e7a36b' },
]
const STYLES = Object.keys(BOX_STYLES) as BoxStyle[]

/** How it's kept: open, or behind one of the locks. The lock itself is set once something's inside. */
const KEEPS: { id: VaultKind | 'open'; name: string; blurb: string; icon: LucideIcon }[] = [
  { id: 'open', name: 'Open', blurb: 'Yours to open any time.', icon: LockOpen },
  { id: 'friends', name: "Friends' approval", blurb: 'Opens only once your friends say yes.', icon: Users },
  { id: 'riddle', name: 'Riddle lock', blurb: 'Opens with an answer only the right people know.', icon: KeyRound },
  { id: 'burn', name: 'Burn after reading', blurb: 'Read it once, then it burns away.', icon: Flame },
]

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
  const [intent, setIntent] = useState<VaultKind | undefined>()
  const info = KIND_INFO[kind]
  const dialog = useDialog<HTMLDivElement>()
  const colors = kind === 'box' && !info.colors.includes(BOX_STYLES[style].color) ? [BOX_STYLES[style].color, ...info.colors.slice(0, 4)] : info.colors

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])

  const create = () => {
    const id = useStore.getState().create(kind, title, color, kind === 'box' ? style : undefined)
    if (id && intent) useStore.getState().update(id, { intent })
    onClose()
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="create-title">Keep a new memory</h2>
        <div className="field first ideas">
          <span>Need an idea?</span>
          <div className="chips">
            {IDEAS.map((idea) => (
              <button
                key={idea.label}
                className={title === idea.title ? 'on' : ''}
                aria-pressed={title === idea.title}
                onClick={() => {
                  setKind(idea.kind)
                  if (idea.style) setStyle(idea.style)
                  setTitle(idea.title)
                  setColor(idea.color)
                  setIntent(idea.intent)
                }}
              >
                {idea.label}
              </button>
            ))}
          </div>
        </div>
        <div className="kinds" style={{ marginTop: 18 }}>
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

        <div className="field">
          <span>How it's kept</span>
          <div className="keeps" role="radiogroup" aria-label="How it's kept">
            {KEEPS.map((k) => {
              const on = (intent ?? 'open') === k.id
              const Icon = k.icon
              return (
                <button key={k.id} role="radio" aria-checked={on} className={`keep-card${on ? ' on' : ''}`} onClick={() => setIntent(k.id === 'open' ? undefined : k.id)}>
                  <Icon size={17} strokeWidth={2.25} aria-hidden />
                  <b>{k.name}</b>
                  <small>{k.blurb}</small>
                </button>
              )
            })}
          </div>
          {intent && <p className="keep-note">Put something inside first, then {intent === 'burn' ? 'set it to burn' : 'lock it'} from the memory's footer.</p>}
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

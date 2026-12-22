import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { TEXT_SIZES, useAccess, useCalm, useDialog, useStrong } from '../a11y'
import { moodWords, useLearn, useRoomMood } from '../learn'
import { KIND_INFO, type MemoryKind } from '../memories'
import { petName } from '../pet'
import { useSound } from '../sound/engine'
import { useStore } from '../store'

function Switch({ on, onChange, label, children }: { on: boolean; onChange: (on: boolean) => void; label: string; children?: ReactNode }) {
  return (
    <button className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>
        <b>{label}</b>
        {children && <small>{children}</small>}
      </span>
      <i aria-hidden />
    </button>
  )
}

/** Settings for seeing, moving and hearing, and for what the house may learn about you. */
export function AccessMenu() {
  const open = useAccess((s) => s.open)
  return open ? <Dialog /> : null
}

function Dialog() {
  const { text, plainWriting, speak, change } = useAccess()
  const strong = useStrong()
  const calm = useCalm()
  const { sfx, music, setSfx, setMusic } = useSound()
  const close = () => change({ open: false })
  const dialog = useDialog<HTMLDivElement>({ onEscape: close })

  return (
    <div className="modal-backdrop access-backdrop" onClick={close}>
      <div ref={dialog} className="modal access" role="dialog" aria-modal="true" aria-labelledby="access-title" onClick={(e) => e.stopPropagation()}>
        <header className="account-head">
          <h2 id="access-title">Accessibility and privacy</h2>
          <button className="icon-btn" aria-label="Close" onClick={close}>
            <X size={16} strokeWidth={2.5} />
          </button>
        </header>

        <section>
          <h3>Seeing</h3>
          <div className="switch-row">
            <b id="text-size">Text size</b>
            <div className="chips" role="group" aria-labelledby="text-size">
              {TEXT_SIZES.map((t) => (
                <button key={t.id} className={text === t.id ? 'on' : ''} aria-pressed={text === t.id} onClick={() => change({ text: t.id })}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <Switch on={strong} onChange={(contrast) => change({ contrast })} label="High contrast">
            Black on white, solid panels, thicker outlines.
          </Switch>
          <Switch on={plainWriting} onChange={(v) => change({ plainWriting: v })} label="Easy-to-read writing">
            Notes and diaries in a plain font instead of handwriting.
          </Switch>
        </section>

        <section>
          <h3>Moving</h3>
          <Switch on={calm} onChange={(motion) => change({ motion })} label="Less motion">
            Cuts instead of camera moves, and a still room.
          </Switch>
          <p className="muted small">No mouse needed for memories, doors and the pet: press Tab to list what's in the room, arrow keys to look around, M for the house plan and Esc to close.</p>
        </section>

        <section>
          <h3>Hearing</h3>
          <Switch on={speak} onChange={(v) => change({ speak: v })} label="Read memories aloud">
            Reads what's inside when you open one.
          </Switch>
          <Switch on={sfx} onChange={setSfx} label="Sounds" />
          <Switch on={music} onChange={setMusic} label="Music" />
        </section>

        <Learned />
      </div>
    </div>
  )
}

/** What the house has learned, in plain sight, with the switches for it. */
function Learned() {
  const { allowed, moodRoom, opened, kinds, quiet, allow, setMoodRoom, forget } = useLearn()
  const mood = useRoomMood()
  const memories = useStore((s) => s.memories)
  const top = (Object.entries(kinds) as [MemoryKind, number][]).sort((a, b) => b[1] - a[1])
  const most = Object.entries(opened)
    .filter(([id]) => memories[id])
    .sort((a, b) => b[1].n - a[1].n)[0]
  const empty = !top.length && !quiet.length

  return (
    <section>
      <h3>What {petName()} learns</h3>
      <Switch on={!!allowed} onChange={allow} label="Learn from what I do">
        Which memories you open and the moods in your diary. Turning this off wipes what was learned.
      </Switch>
      {allowed && (
        <Switch on={moodRoom} onChange={setMoodRoom} label="Room follows my mood">
          {!moodRoom ? 'The light and music stay the same.' : mood ? moodWords(mood) : 'Stamp a mood in a diary and the light and music follow it.'}
        </Switch>
      )}
      <div className="learned">
        {empty ? (
          <p>Nothing learned yet.</p>
        ) : (
          <ul>
            {top.length > 0 && <li>Opened: {top.map(([k, n]) => `${KIND_INFO[k].name.toLowerCase()} ${n}×`).join(', ')}</li>}
            {most && <li>Opened most: {memories[most[0]].title}</li>}
            {quiet.length > 0 && <li>Not to bring up again: {quiet.map((id) => memories[id]?.title).filter(Boolean).join(', ') || quiet.length}</li>}
          </ul>
        )}
        <button className="ghost small danger" disabled={empty} onClick={forget}>
          Forget everything
        </button>
      </div>
      <p className="muted small">Kept only in this browser. It isn't part of your cloud save or your share link.</p>
    </section>
  )
}

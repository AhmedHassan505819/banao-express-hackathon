import { Flame, KeyRound, Minus, Plus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cloudEnabled } from '../../cloud'
import type { Memory, VaultKind } from '../../memories'
import { sfx } from '../../sound/sfx'
import { armBurn, lockWithFriends, lockWithRiddle } from '../../vault'
import './locks.css'

const KINDS: { id: VaultKind; Icon: typeof Users; name: string; blurb: string }[] = [
  { id: 'friends', Icon: Users, name: 'Ask my friends', blurb: "It only opens once enough friends say yes. Made for things from an ex." },
  { id: 'riddle', Icon: KeyRound, name: 'A riddle', blurb: 'Only someone who knows the answer can open it.' },
  { id: 'burn', Icon: Flame, name: 'Burn after reading', blurb: 'Read it one last time, then it burns when you close it.' },
]

/** Lock a memory away: behind your friends' say-so, a riddle, or one last reading. */
export function LockDialog({ m, onClose, onLocked }: { m: Memory; onClose: () => void; onLocked: (link?: string) => void }) {
  const [kind, setKind] = useState<VaultKind>(/ex\b/i.test(m.title) ? 'friends' : cloudEnabled ? 'friends' : 'riddle')
  const [needed, setNeeded] = useState(3)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const empty = !m.things.length

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose, busy])

  const go = async () => {
    setBusy(true)
    setError('')
    try {
      if (kind === 'friends') {
        const link = await lockWithFriends(m.id, needed, question.trim() || `Can I open "${m.title}" now?`)
        sfx.lock()
        onLocked(link)
      } else if (kind === 'riddle') {
        await lockWithRiddle(m.id, question.trim(), answer)
        sfx.lock()
        onLocked()
      } else {
        armBurn(m.id)
        sfx.lock()
        onLocked()
      }
    } catch (e) {
      console.warn(e)
      setError(e instanceof Error && e.message.length < 90 ? e.message : "That didn't work. Check your connection and try again.")
      setBusy(false)
    }
  }

  const ready = !empty && (kind !== 'riddle' || (question.trim() && answer.trim()))

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal lock-modal" role="dialog" aria-modal="true" aria-labelledby="lock-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="lock-title">Lock “{m.title}”</h2>
        {empty && <p className="lock-note">Put something inside first: there's nothing to lock away yet.</p>}
        <div className="lock-kinds" role="radiogroup" aria-label="How it opens">
          {KINDS.map(({ id, Icon, name, blurb }) => {
            const off = id === 'friends' && !cloudEnabled
            return (
              <button key={id} role="radio" aria-checked={kind === id} className={`kind-card ${kind === id ? 'on' : ''}`} disabled={off} onClick={() => setKind(id)}>
                <span className="kind-icon" aria-hidden>
                  <Icon size={20} strokeWidth={2} />
                </span>
                <b>{name}</b>
                <small>{off ? 'Needs the cloud, which is off on this copy.' : blurb}</small>
              </button>
            )
          })}
        </div>

        {kind === 'friends' && (
          <>
            <div className="field">
              <span>How many friends have to say yes?</span>
              <div className="stepper">
                <button className="icon-btn" aria-label="Fewer" disabled={needed <= 1} onClick={() => setNeeded(needed - 1)}>
                  <Minus size={16} strokeWidth={2.5} />
                </button>
                <b aria-live="polite">{needed}</b>
                <button className="icon-btn" aria-label="More" disabled={needed >= 10} onClick={() => setNeeded(needed + 1)}>
                  <Plus size={16} strokeWidth={2.5} />
                </button>
              </div>
            </div>
            <label className="field">
              <span>What should they decide?</span>
              <input value={question} maxLength={160} placeholder="Am I over them yet? Can I look at these again?" onChange={(e) => setQuestion(e.target.value)} />
            </label>
            <p className="lock-note">Everything inside is encrypted on this device. The key waits on the server and only comes back once {needed === 1 ? 'a friend says' : `${needed} friends say`} yes through your link.</p>
          </>
        )}

        {kind === 'riddle' && (
          <>
            <label className="field">
              <span>The question</span>
              <input value={question} maxLength={120} placeholder="Where did we first meet?" onChange={(e) => setQuestion(e.target.value)} />
            </label>
            <label className="field">
              <span>The answer</span>
              <input value={answer} maxLength={80} placeholder="Capital letters and spaces don't matter" onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && void go()} />
            </label>
            <p className="lock-note">The answer is the key: nobody, you included, can open it without it. There's no way to reset it.</p>
          </>
        )}

        {kind === 'burn' && <p className="lock-note">Next time it's opened you get one last read. When you close it, it burns, and it's gone for good.</p>}

        {error && (
          <p className="lock-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button onClick={() => void go()} disabled={!ready || busy}>
            {busy ? 'Locking…' : kind === 'burn' ? 'Set it to burn' : 'Lock it away'}
          </button>
        </div>
      </div>
    </div>
  )
}

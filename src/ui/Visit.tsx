import { useEffect, useState } from 'react'
import { sfx } from '../sound/sfx'
import { mascot } from './icons'
import './locks/locks.css'

/** The front door of a house someone shared: knock and go in. */
export function VisitDoor({ state, houseName, owner, onEnter }: { state: 'loading' | 'ready' | 'missing'; houseName: string; owner: string; onEnter: () => void }) {
  return (
    <div className="visit-door">
      <div className="visit-card" aria-live="polite">
        <img className="locked-mascot" src={mascot(state === 'missing' ? 'mochi-sleep' : 'mochi-wave')} alt="" />
        {state === 'loading' && <p className="locked-hint">Finding the house…</p>}
        {state === 'missing' && (
          <>
            <h1>Nobody lives at this link</h1>
            <p className="locked-hint">It may have been mistyped, or the house isn't shared any more.</p>
            <a className="visit-own" href="/">
              Build your own memory house
            </a>
          </>
        )}
        {state === 'ready' && (
          <>
            <p className="locked-kicker">You're invited</p>
            <h1>{houseName}</h1>
            <p className="locked-hint">
              {owner ? `${owner} left the door open.` : 'The door is open.'} Look around, open their memories, and if something's locked with friends, you can add your say.
            </p>
            <button
              onClick={() => {
                sfx.door()
                onEnter()
              }}
            >
              Step inside
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/** Embers and an orange glow when a burn-after-reading memory goes up. */
export function BurnFlash() {
  const [n, setN] = useState(0)
  useEffect(() => {
    const on = () => {
      sfx.burn()
      setN((x) => x + 1)
    }
    window.addEventListener('memory-burn', on)
    return () => window.removeEventListener('memory-burn', on)
  }, [])
  useEffect(() => {
    if (!n) return
    const id = setTimeout(() => setN(0), 1700)
    return () => clearTimeout(id)
  }, [n])
  if (!n) return null
  return (
    <div className="burn-flash" key={n} aria-hidden>
      {Array.from({ length: 26 }, (_, i) => (
        <i key={i} style={{ left: `${8 + Math.random() * 84}%`, animationDelay: `${Math.random() * 0.5}s`, ['--dx' as string]: `${(Math.random() - 0.5) * 120}px` }} />
      ))}
    </div>
  )
}

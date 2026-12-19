import { Heart, Lock, X } from 'lucide-react'
import { useEffect } from 'react'
import { fullness, heartsOf, TRICKS, usePet } from '../pet'
import { useStore } from '../store'
import { useNow } from '../useNow'
import { mascot } from './icons'

/** What you can do with Mochi. Opens when Mochi is clicked; tricks unlock as you grow closer. */
export function PetMenu() {
  const open = usePet((s) => s.menu)
  const xp = usePet((s) => s.xp)
  const fedAt = usePet((s) => s.fedAt)
  const phase = useStore((s) => s.phase)
  const now = useNow(30_000, open)
  const hearts = heartsOf(xp)
  const tummy = fullness(fedAt, now)

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && usePet.getState().setMenu(false)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  useEffect(() => {
    if (phase !== 'idle') usePet.getState().setMenu(false)
  }, [phase])

  if (!open) return null
  const mood = tummy < 0.25 ? 'Hungry' : hearts >= 4 ? 'Adores you' : hearts >= 2 ? 'Happy' : 'Curious about you'

  return (
    <aside className="pet-menu" aria-label="Mochi">
      <header>
        <img src={mascot(tummy < 0.25 ? 'mochi-peek' : 'mochi-heart')} alt="" />
        <div>
          <h2>Mochi</h2>
          <p>{mood}</p>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => usePet.getState().setMenu(false)}>
          <X size={15} strokeWidth={2.5} />
        </button>
      </header>
      <div className="pet-stats">
        <span className="pet-hearts" aria-label={`Friendship: ${hearts} of 5 hearts`}>
          {Array.from({ length: 5 }, (_, i) => (
            <Heart key={i} size={16} strokeWidth={2.25} className={i < hearts ? 'on' : ''} aria-hidden />
          ))}
        </span>
        <span className="pet-tummy">
          Tummy
          <span className="pet-bar" aria-label={`Tummy ${Math.round(tummy * 100)}% full`}>
            <span style={{ width: `${Math.round(tummy * 100)}%` }} />
          </span>
        </span>
      </div>
      <div className="pet-tricks">
        {TRICKS.map((t) => {
          const locked = hearts < t.hearts
          return (
            <button key={t.id} className={locked ? 'ghost locked' : 'ghost'} disabled={locked} onClick={() => usePet.getState().act(t.id)}>
              {locked && <Lock size={13} strokeWidth={2.5} aria-hidden />}
              {t.label}
              {locked && <small>{t.hearts} {t.hearts === 1 ? 'heart' : 'hearts'}</small>}
            </button>
          )
        })}
      </div>
    </aside>
  )
}

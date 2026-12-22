import { Heart, Lock, X } from 'lucide-react'
import { useEffect } from 'react'
import { useDialog } from '../a11y'
import { fullness, heartsOf, petImage, PETS, TRICKS, usePet, type PetKind } from '../pet'
import { useStore } from '../store'
import { useNow } from '../useNow'

/** What you can do with a pet. Opens when one is clicked; tricks unlock as you grow closer. */
export function PetMenu() {
  const open = usePet((s) => s.menu)
  const bond = usePet((s) => (s.menu ? s.bond[s.menu] : null))
  const xp = bond?.xp ?? 0
  const fedAt = bond?.fedAt ?? 0
  const phase = useStore((s) => s.phase)
  const now = useNow(30_000, !!open)
  const hearts = heartsOf(xp)
  const tummy = fullness(fedAt, now)
  const panel = useDialog<HTMLElement>({ on: !!open, trap: false })

  useEffect(() => {
    if (!open) return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && usePet.getState().setMenu(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [open])
  useEffect(() => {
    if (phase !== 'idle') usePet.getState().setMenu(null)
  }, [phase])

  if (!open) return null
  const mood = tummy < 0.25 ? 'Hungry' : hearts >= 4 ? 'Adores you' : hearts >= 2 ? 'Happy' : 'Curious about you'

  return (
    <aside ref={panel} className="pet-menu" aria-label={PETS[open].name}>
      <header>
        <img src={petImage(open)} alt="" />
        <div>
          <h2>{PETS[open].name}</h2>
          <p>
            {PETS[open].blurb} · {mood}
          </p>
        </div>
        <button className="icon-btn" aria-label="Close" onClick={() => usePet.getState().setMenu(null)}>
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
            <button key={t.id} className={locked ? 'ghost locked' : 'ghost'} disabled={locked} onClick={() => usePet.getState().act(t.id, open)}>
              {locked && <Lock size={13} strokeWidth={2.5} aria-hidden />}
              {t.label}
              {locked && <small>{t.hearts} {t.hearts === 1 ? 'heart' : 'hearts'}</small>}
            </button>
          )
        })}
      </div>
      <div className="pet-swap" role="radiogroup" aria-label="Your pet">
        {(Object.keys(PETS) as PetKind[]).map((k) => (
          <button key={k} role="radio" aria-checked={open === k} className={open === k ? 'on' : ''} onClick={() => k !== open && usePet.getState().choose(k)}>
            <img src={petImage(k)} alt="" />
            {PETS[k].name}
          </button>
        ))}
      </div>
    </aside>
  )
}

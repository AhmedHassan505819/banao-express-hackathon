import { useEffect, useState } from 'react'
import { useHome } from '../home'
import { useStore } from '../store'
import './sleep.css'

/** The night passing: the screen sinks into a starry dark, z's drift up, and morning comes. */
export function SleepOverlay() {
  const sleeping = useHome((s) => s.sleeping)
  const name = useStore((s) => s.profile?.name)
  const [shown, setShown] = useState<'off' | 'night' | 'morning'>('off')
  useEffect(() => {
    if (sleeping === 'falling') {
      const id = setTimeout(() => setShown('night'), 900) // after the first lamps go out
      return () => clearTimeout(id)
    }
    if (sleeping === 'waking') setShown('morning')
    if (sleeping === 'awake') {
      const id = setTimeout(() => setShown('off'), 50)
      return () => clearTimeout(id)
    }
  }, [sleeping])
  if (shown === 'off') return null
  return (
    <div className={`sleep ${shown}`} role="status" aria-live="polite">
      <div className="sleep-sky" aria-hidden>
        {Array.from({ length: 40 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 70}%`, animationDelay: `${(i % 7) * 0.4}s` }} />
        ))}
      </div>
      <div className="sleep-z" aria-hidden>
        <span>z</span>
        <span>z</span>
        <span>Z</span>
      </div>
      <p>{shown === 'night' ? 'Sleeping…' : `Good morning${name ? `, ${name}` : ''}!`}</p>
    </div>
  )
}

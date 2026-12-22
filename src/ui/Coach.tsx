import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cam } from '../cam'
import { usePet } from '../pet'
import { useStore } from '../store'
import { mascot, type MochiPose } from './icons'

/**
 * First visit tips, said by your pet one at a time. Each moves on by itself once you've done the thing
 * (or with "Got it"), and they never come back once finished.
 */
const KEY = 'memory-house-coach'
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const TIPS: { pose: MochiPose; line: string }[] = [
  { pose: 'mochi-wave', line: TOUCH ? 'Drag anywhere to look around. You never walk here, you just turn.' : 'Drag, or swipe with two fingers on your trackpad, to look around. You never walk here, you just turn.' },
  { pose: 'mochi-peek', line: `I left you a welcome box. ${TOUCH ? 'Tap' : 'Click'} it to open it, then drop in a photo.` },
  { pose: 'mochi-cheer', line: TOUCH ? 'Tap the map up top to open the House plan and build more rooms.' : 'Press M, or open the House plan, to build more rooms.' },
  { pose: 'mochi-heart', line: `And ${TOUCH ? 'tap' : 'click'} me any time. I know a few tricks.` },
]

export function Coach() {
  const [step, setStep] = useState(() => Number(localStorage.getItem(KEY) ?? 0))
  const phase = useStore((s) => s.phase)
  const plan = useStore((s) => s.plan)
  const petted = usePet((s) => s.menu)

  const advance = (to = step + 1) => {
    localStorage.setItem(KEY, String(to))
    setStep(to)
  }

  // each tip clears itself when you do what it says
  useEffect(() => {
    if (step !== 0) return
    const start = cam.targetYaw
    const id = setInterval(() => Math.abs(cam.targetYaw - start) > 0.6 && advance(1), 300)
    return () => clearInterval(id)
  })
  useEffect(() => {
    if (step === 1 && phase === 'inspecting') advance(2)
    if (step === 2 && plan !== 'closed') advance(3)
    if (step === 3 && petted) advance(4)
  })

  if (step >= TIPS.length || phase === 'inspecting' || plan !== 'closed' || (petted && step !== 3)) return null
  const tip = TIPS[step]
  return (
    <aside className="coach" role="status" key={step}>
      <img src={mascot(tip.pose)} alt="" />
      <p>{tip.line}</p>
      <div className="coach-actions">
        <span className="coach-count">
          {step + 1} of {TIPS.length}
        </span>
        <button className="ghost small" onClick={() => advance()}>
          Got it
        </button>
        <button className="icon-btn" aria-label="Skip the tips" onClick={() => advance(TIPS.length)}>
          <X size={14} strokeWidth={2.5} />
        </button>
      </div>
    </aside>
  )
}

export const coachDone = () => Number(localStorage.getItem(KEY) ?? 0) >= TIPS.length
export const resetCoach = () => localStorage.removeItem(KEY)

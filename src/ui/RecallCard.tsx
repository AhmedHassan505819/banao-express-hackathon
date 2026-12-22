import { useEffect, useState } from 'react'
import { announce } from '../a11y'
import { recall, useLearn, type Recall } from '../learn'
import { petImage, petName, usePet } from '../pet'
import { openMemory } from '../roomActions'
import { useStore } from '../store'
import { coachDone } from './Coach'

/**
 * Once a day the pet brings back a memory and says why it picked that one. The first time, it asks
 * whether it may learn from what you open; it works either way, just less personally.
 */
export function RecallCard() {
  const [pick, setPick] = useState<Recall | null>(null)
  const [asking, setAsking] = useState(false)
  const idle = useStore((s) => s.phase === 'idle' && s.plan === 'closed' && !s.held)
  const menu = usePet((s) => s.menu)
  const pet = usePet((s) => s.chosen)
  const gone = useStore((s) => !!pick && !s.memories[pick.id])

  // a few quiet seconds after coming in, and never on top of the first-visit tips
  useEffect(() => {
    if (pick || asking || !idle || menu) return
    const id = setInterval(() => {
      const l = useLearn.getState()
      if (!coachDone()) return
      if (l.allowed === null) return setAsking(true)
      const sample = !useStore.getState().profile
      // the sample house is for looking around: it offers one each visit
      if (l.offeredOn === new Date().toDateString() && !(sample && !shownInSample)) return
      const [best] = recall(Object.values(useStore.getState().memories))
      if (!best) return
      shownInSample = true
      l.offered()
      setPick(best)
    }, 4000)
    return () => clearInterval(id)
  }, [pick, asking, idle, menu])

  useEffect(() => {
    if (asking) announce(`${petName()} has a question for you.`)
    else if (pick) announce(`${petName()} found a memory. ${pick.headline}: ${pick.title}.`)
  }, [asking, pick])

  if (!idle || menu) return null

  if (asking)
    return (
      <aside className="coach recall" aria-label={`A question from ${petName()}`}>
        <img src={petImage(pet)} alt="" />
        <div>
          <h2>Can I learn what you love?</h2>
          <p>I'd remember which memories you open and the moods you stamp in your diary, to bring back the right memories and set the room's light. It stays in this browser, and you can wipe it any time.</p>
        </div>
        <div className="coach-actions">
          {[true, false].map((yes) => (
            <button
              key={String(yes)}
              className="ghost small"
              onClick={() => {
                useLearn.getState().allow(yes)
                setAsking(false)
              }}
            >
              {yes ? 'Yes, learn' : 'No, thanks'}
            </button>
          ))}
        </div>
      </aside>
    )

  if (!pick || gone) return null
  return (
    <aside className="coach recall" aria-label="A memory to look back on">
      <img src={petImage(pet)} alt="" />
      <div>
        <p className="recall-when">{pick.headline}</p>
        <h2>{pick.title}</h2>
        <p>{pick.why}</p>
      </div>
      <div className="coach-actions">
        <button className="link" onClick={() => (useLearn.getState().keepQuiet(pick.id), setPick(null))}>
          Don't bring this up again
        </button>
        <button className="ghost small" onClick={() => setPick(null)}>
          Not now
        </button>
        <button className="small" onClick={() => (setPick(null), openMemory(pick.id))}>
          Open it
        </button>
      </div>
    </aside>
  )
}

let shownInSample = false
/** Let the sample house offer a memory again (it's loaded fresh each time). */
export const resetRecall = () => (shownInSample = false)

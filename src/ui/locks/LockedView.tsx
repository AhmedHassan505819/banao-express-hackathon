import { Flame, KeyRound, Lock, Users } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { isVaulted, type Memory } from '../../memories'
import { sfx } from '../../sound/sfx'
import { useStore } from '../../store'
import { askUrl, burnAway, lockInfo, openWithFriends, openWithRiddle, yesVotes, type LockInfo } from '../../vault'
import { VISIT } from '../../visit'
import { mascot } from '../icons'
import { MemoryStage } from '../memory/MemoryStage'
import { LinkBox, Tally, VoteForm } from './parts'
import './locks.css'

/** A memory that is locked away: who or what can open it, and the way to try. */
export function LockedView({ m }: { m: Memory }) {
  const v = m.vault
  return (
    <MemoryStage m={m} meta="Locked">
      <div className="locked">
        {v?.kind === 'friends' && <FriendLock m={m} />}
        {v?.kind === 'riddle' && <RiddleLock m={m} />}
      </div>
    </MemoryStage>
  )
}

function FriendLock({ m }: { m: Memory }) {
  const v = m.vault as Extract<NonNullable<Memory['vault']>, { kind: 'friends' }>
  const [info, setInfo] = useState<LockInfo | null>(null)
  const [failed, setFailed] = useState(false)
  const [opening, setOpening] = useState(false)
  const yes = yesVotes(info)
  const ready = !!info && yes >= info.needed
  const was = useRef(0)

  // keep the count fresh while it's open, so friends' answers turn up as they come in
  useEffect(() => {
    let live = true
    const load = () =>
      lockInfo(v.lockId)
        .then((i) => {
          if (!live) return
          setInfo(i)
          setFailed(!i)
          const n = yesVotes(i)
          if (n > was.current && was.current) sfx.pop()
          was.current = n
        })
        .catch(() => live && setFailed(true))
    load()
    const id = setInterval(load, 4000)
    return () => {
      live = false
      clearInterval(id)
    }
  }, [v.lockId])

  const open = async () => {
    setOpening(true)
    const ok = await openWithFriends(m.id).catch(() => false)
    if (ok) sfx.tada()
    else {
      sfx.rattle()
      setOpening(false)
    }
  }

  return (
    <div className="locked-card">
      <img className="locked-mascot" src={mascot(ready ? 'mochi-cheer' : 'mochi-peek')} alt="" />
      <p className="locked-kicker">
        <Users size={15} strokeWidth={2.25} aria-hidden /> Locked by friends
      </p>
      <h3>
        {ready
          ? 'Your friends said yes. You can open it.'
          : VISIT
            ? `${info?.owner ?? 'They'} can't open this until ${v.needed} ${v.needed === 1 ? 'friend says' : 'friends say'} yes.`
            : `This opens once ${v.needed} ${v.needed === 1 ? 'friend says' : 'friends say'} yes.`}
      </h3>
      {v.question && <p className="locked-question">“{v.question}”</p>}
      {info && <Tally info={info} />}
      {failed && !info && <p className="lock-error">Can't reach the lock right now. It'll keep trying.</p>}

      {VISIT ? (
        info && !ready && <VoteForm lockId={v.lockId} info={info} onVoted={setInfo} />
      ) : ready ? (
        <button className="locked-open" onClick={() => void open()} disabled={opening}>
          <Lock size={17} strokeWidth={2.25} aria-hidden /> {opening ? 'Opening…' : 'Open it'}
        </button>
      ) : (
        <>
          <p className="locked-hint">Send this to your friends. Each of them says yes or not yet.</p>
          <LinkBox url={askUrl(v.lockId)} text={`I locked "${m.title}" and need you to decide if I can open it.`} />
        </>
      )}
    </div>
  )
}

function RiddleLock({ m }: { m: Memory }) {
  const v = m.vault as Extract<NonNullable<Memory['vault']>, { kind: 'riddle' }>
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(0)

  const tryIt = async () => {
    if (!answer.trim()) return
    setBusy(true)
    const ok = await openWithRiddle(m.id, answer)
    setBusy(false)
    if (ok) sfx.unlock()
    else {
      sfx.rattle()
      setWrong((n) => n + 1)
    }
  }

  return (
    <div className="locked-card">
      <img className="locked-mascot" src={mascot(wrong ? 'mochi-sleep' : 'mochi-peek')} alt="" />
      <p className="locked-kicker">
        <KeyRound size={15} strokeWidth={2.25} aria-hidden /> Locked with a riddle
      </p>
      <h3>{v.question}</h3>
      <form
        className={`riddle-form${wrong ? ' shake' : ''}`}
        key={wrong}
        onSubmit={(e) => {
          e.preventDefault()
          void tryIt()
        }}
      >
        <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Your answer" aria-label="Your answer" autoFocus />
        <button type="submit" disabled={busy || !answer.trim()}>
          {busy ? 'Trying…' : 'Open'}
        </button>
      </form>
      <p className="locked-hint" aria-live="polite">
        {wrong ? (wrong > 2 ? 'Still not it. Mochi suggests a nap and a fresh guess.' : 'Not quite. Try again.') : "Capital letters and spaces don't matter."}
      </p>
    </div>
  )
}

/**
 * Burn after reading: a warning first, then the memory as usual for one last look. Closing it,
 * however that happens, sets it alight.
 */
export function BurnGate({ m, children }: { m: Memory; children: React.ReactNode }) {
  const [reading, setReading] = useState(false)
  const was = useRef(false)
  useEffect(() => {
    was.current = reading
  }, [reading])
  useEffect(
    () => () => {
      const st = useStore.getState()
      const still = st.memories[m.id]
      // carried off to another room: not closed, so it gets its last read there instead
      if (was.current && still?.vault?.kind === 'burn' && !VISIT && st.held !== m.id) burnAway(m.id)
    },
    [m.id],
  )

  if (reading)
    return (
      <>
        {children}
        <div className="burn-banner" role="status">
          <Flame size={15} strokeWidth={2.25} aria-hidden /> Last read: this burns when you close it
        </div>
      </>
    )

  return (
    <MemoryStage m={m} meta="Burns after reading">
      <div className="locked">
        <div className="locked-card burn">
          <img className="locked-mascot" src={mascot('mochi-peek')} alt="" />
          <p className="locked-kicker">
            <Flame size={15} strokeWidth={2.25} aria-hidden /> Burns after reading
          </p>
          {VISIT ? (
            <h3>This one is only for its owner, and only once.</h3>
          ) : (
            <>
              <h3>One last read?</h3>
              <p className="locked-hint">You can look at everything inside one more time. When you close it, it burns, and it's gone for good.</p>
              <button className="locked-open burn-go" onClick={() => setReading(true)}>
                <Flame size={17} strokeWidth={2.25} aria-hidden /> Read it one last time
              </button>
            </>
          )}
        </div>
      </div>
    </MemoryStage>
  )
}

export const needsGate = (m: Memory) => isVaulted(m) || m.vault?.kind === 'burn'

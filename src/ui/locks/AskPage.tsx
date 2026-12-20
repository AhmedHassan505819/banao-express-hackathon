import { House, Lock, LockOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { initAudio } from '../../sound/engine'
import { lockInfo, yesVotes, type LockInfo } from '../../vault'
import { mascot } from '../icons'
import { Tally, VoteForm } from './parts'
import './locks.css'
import './ask.css'

/**
 * Where a friend lands from a lock link: whose memory it is, what they're asking, and a yes or a
 * not yet. No 3D here, so it opens fast on any phone.
 */
export default function AskPage({ id }: { id: string }) {
  const [info, setInfo] = useState<LockInfo | null | undefined>(undefined)
  const [voted, setVoted] = useState(false)

  useEffect(() => {
    lockInfo(id).then(setInfo, () => setInfo(null))
    const unlock = () => initAudio()
    window.addEventListener('pointerdown', unlock, { once: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [id])

  useEffect(() => {
    document.title = info ? `${info.owner} needs your say · Memory House` : 'Memory House'
  }, [info])

  const yes = yesVotes(info ?? null)
  const open = !!info && (info.opened || yes >= info.needed)

  return (
    <main className="ask-page">
      <a className="ask-brand" href="/">
        <House size={18} strokeWidth={2.25} aria-hidden /> Memory House
      </a>
      <section className="ask-card" aria-live="polite">
        {info === undefined && <p className="ask-loading">Finding the lock…</p>}
        {info === null && (
          <>
            <img className="locked-mascot" src={mascot('mochi-sleep')} alt="" />
            <h1>This link doesn't open anything</h1>
            <p className="locked-hint">It may have been mistyped, or the memory was deleted.</p>
          </>
        )}
        {info && (
          <>
            <img className="locked-mascot" src={mascot(open ? 'mochi-cheer' : voted ? 'mochi-heart' : 'mochi-peek')} alt="" />
            <p className="locked-kicker">
              {open ? <LockOpen size={15} strokeWidth={2.25} aria-hidden /> : <Lock size={15} strokeWidth={2.25} aria-hidden />}
              {open ? 'Ready to open' : `${info.owner} needs ${info.needed === 1 ? 'a friend' : `${info.needed} friends`} to agree`}
            </p>
            <h1>
              {info.owner} locked away <span className="ask-title">“{info.title}”</span>
            </h1>
            {info.question && <p className="locked-question">{info.question}</p>}
            <Tally info={info} />
            {open ? (
              <p className="locked-hint">Enough friends said yes. It's {info.owner}'s to open now.</p>
            ) : voted ? (
              <p className="locked-hint">Thanks. {info.owner} sees your answer straight away. You can change your mind here any time.</p>
            ) : (
              <p className="locked-hint">It stays locked until enough friends say yes. What do you think?</p>
            )}
            {!open && (
              <VoteForm
                lockId={id}
                info={info}
                onVoted={(next) => {
                  setInfo(next)
                  setVoted(true)
                }}
              />
            )}
          </>
        )}
      </section>
      <a className="ask-cta" href="/">
        Build your own memory house
      </a>
    </main>
  )
}

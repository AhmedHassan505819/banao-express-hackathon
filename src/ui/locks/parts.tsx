import { Check, Copy, Share2, ThumbsDown, ThumbsUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import { sfx } from '../../sound/sfx'
import { vote, yesVotes, type LockInfo } from '../../vault'
import './locks.css'

/** A link with copy and share buttons. */
export function LinkBox({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // older browsers: select it so it can be copied by hand
      ;(document.getElementById('link-box') as HTMLInputElement | null)?.select()
      return
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  const share = () => navigator.share?.({ title: 'Memory House', text, url }).catch(() => {})
  return (
    <div className="link-box">
      <input id="link-box" readOnly value={url} aria-label="Link" onFocus={(e) => e.target.select()} />
      <div className="link-actions">
        <button className="ghost" onClick={() => void copy()}>
          {copied ? <Check size={15} strokeWidth={2.5} aria-hidden /> : <Copy size={15} strokeWidth={2.25} aria-hidden />}
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {'share' in navigator ? (
          <button className="ghost" onClick={share}>
            <Share2 size={15} strokeWidth={2.25} aria-hidden /> Share
          </button>
        ) : (
          <a className="ghost-link" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`} target="_blank" rel="noreferrer">
            Send on WhatsApp
          </a>
        )}
      </div>
    </div>
  )
}

/** How many have said yes, as filled-in dots, and what everyone said. */
export function Tally({ info }: { info: LockInfo }) {
  const yes = yesVotes(info)
  return (
    <div className="tally">
      <div className="tally-dots" role="img" aria-label={`${yes} of ${info.needed} said yes`}>
        {Array.from({ length: info.needed }, (_, i) => (
          <span key={i} className={i < yes ? 'on' : ''} />
        ))}
        <b>
          {Math.min(yes, info.needed)} of {info.needed}
        </b>
      </div>
      {info.votes.length > 0 && (
        <ul className="votes">
          {info.votes.map((v, i) => (
            <li key={i} className={v.yes ? 'yes' : 'no'}>
              <span className="vote-mark" aria-hidden>
                {v.yes ? <ThumbsUp size={13} strokeWidth={2.5} /> : <ThumbsDown size={13} strokeWidth={2.5} />}
              </span>
              <b>{v.name}</b> {v.yes ? 'says yes' : 'says not yet'}
              {v.note && <q>{v.note}</q>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const NAME = 'memory-house-friend-name'

/** A friend's say: yes or not yet, with their name and a few words. */
export function VoteForm({ lockId, info, onVoted }: { lockId: string; info: LockInfo; onVoted: (info: LockInfo) => void }) {
  const [name, setName] = useState(() => localStorage.getItem(NAME) ?? '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<null | 'yes' | 'no'>(null)
  const [error, setError] = useState('')
  useEffect(() => void (name && localStorage.setItem(NAME, name)), [name])

  const send = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no')
    setError('')
    try {
      const next = await vote(lockId, name, yes, note)
      if (yes) sfx.happy()
      else sfx.hm()
      onVoted(next)
    } catch (e) {
      console.warn(e)
      setError("Your answer didn't send. Check your connection and try again.")
    }
    setBusy(null)
  }

  return (
    <div className="vote-form">
      <label className="field first">
        <span>Your name</span>
        <input value={name} maxLength={40} placeholder="So they know who said it" onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span>A few words (optional)</span>
        <input value={note} maxLength={140} placeholder={`Tell ${info.owner} why`} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && (
        <p className="lock-error" role="alert">
          {error}
        </p>
      )}
      <div className="vote-buttons">
        <button className="ghost" disabled={!!busy || !name.trim()} onClick={() => void send(false)}>
          <ThumbsDown size={16} strokeWidth={2.25} aria-hidden /> {busy === 'no' ? 'Sending…' : 'Not yet'}
        </button>
        <button disabled={!!busy || !name.trim()} onClick={() => void send(true)}>
          <ThumbsUp size={16} strokeWidth={2.25} aria-hidden /> {busy === 'yes' ? 'Sending…' : 'Yes, let them open it'}
        </button>
      </div>
    </div>
  )
}

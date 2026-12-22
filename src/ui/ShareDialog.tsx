import { useEffect, useState } from 'react'
import { useDialog } from '../a11y'
import { cloudEnabled } from '../cloud'
import { existingShare, shareHouse } from '../share'
import { useStore } from '../store'
import { mascot } from './icons'
import { LinkBox } from './locks/parts'
import './locks/locks.css'

/** Make (or refresh) a link anyone can use to walk through this house. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const house = useStore((s) => s.profile?.houseName ?? 'your house')
  const [url, setUrl] = useState<string | null>(existingShare)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<[number, number]>([0, 0])
  const [error, setError] = useState('')
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose, busy])

  const go = async () => {
    setBusy(true)
    setError('')
    try {
      setUrl(await shareHouse((done, total) => setProgress([done, total])))
      setFresh(true)
    } catch (e) {
      console.warn(e)
      setError("Couldn't make the link. Check your connection and try again.")
    }
    setBusy(false)
  }

  const [done, total] = progress
  const dialog = useDialog<HTMLDivElement>()

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div ref={dialog} className="modal small share-modal" role="dialog" aria-modal="true" aria-labelledby="share-title" onClick={(e) => e.stopPropagation()}>
        <img className="share-mascot" src={mascot('mochi-wave')} alt="" />
        <h2 id="share-title">Invite people round</h2>
        <p className="lock-note">
          Anyone with the link can walk through {house} and open your memories, photos and voice notes included. Locked memories stay locked, and friends can vote on them while they're there.
          Nobody can change anything.
        </p>
        {!cloudEnabled ? (
          <p className="lock-error">Sharing needs the cloud, which is off on this copy.</p>
        ) : url && !busy ? (
          <>
            <LinkBox url={url} text={`Come and look round ${house}.`} />
            <p className="lock-note">{fresh ? 'Done. The link shows your house as it is right now.' : 'The link shows your house as it was when you last shared it.'}</p>
          </>
        ) : null}
        {busy && (
          <p className="lock-note" role="status">
            {total ? `Packing up photos and recordings… ${done} of ${total}` : 'Packing up your house…'}
          </p>
        )}
        {error && (
          <p className="lock-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          <button className="ghost" onClick={onClose} disabled={busy}>
            {url ? 'Done' : 'Not now'}
          </button>
          {cloudEnabled && (
            <button onClick={() => void go()} disabled={busy}>
              {busy ? 'Sharing…' : url ? 'Update the link' : 'Make a link'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

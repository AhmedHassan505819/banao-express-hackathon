import { Cloud, CloudOff, LogOut, Mail, X } from 'lucide-react'
import { useState } from 'react'
import { useDialog } from '../a11y'
import { cloudEnabled, googleEnabled, sendMagicLink, signInWithGoogle, signOut, useAccount } from '../cloud'
import { useStore } from '../store'

/** Your house and your account: sign in to keep it on every device, start over, or visit the sample. */
export function AccountDialog({ onClose, onNewHouse, onSample, signInOnly = false }: { onClose: () => void; onNewHouse: () => void; onSample: () => void; signInOnly?: boolean }) {
  const profile = useStore((s) => s.profile)
  const { user, sync } = useAccount()
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const dialog = useDialog<HTMLDivElement>({ onEscape: onClose })

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      await sendMagicLink(email.trim())
      setSent(true)
    } catch (e) {
      setError((e as Error).message || 'Could not send the link. Try again in a minute.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop account-backdrop" onClick={onClose}>
      <div ref={dialog} className="modal account" role="dialog" aria-modal="true" aria-labelledby="account-title" onClick={(e) => e.stopPropagation()}>
        <header className="account-head">
          <h2 id="account-title">{signInOnly && !user ? 'Sign in' : (profile?.houseName ?? 'The sample house')}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}>
            <X size={16} strokeWidth={2.5} />
          </button>
        </header>
        {profile && !signInOnly && <p className="muted">Lived in by {profile.name} since {new Date(profile.since).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.</p>}

        <section className="account-cloud">
          {!cloudEnabled ? (
            <p className="account-status">
              <CloudOff size={18} strokeWidth={2} aria-hidden /> Saved in this browser. Clearing your browsing data would clear the house too.
            </p>
          ) : user ? (
            <>
              <p className="account-status">
                <Cloud size={18} strokeWidth={2} aria-hidden />
                <span>
                  Signed in as <b>{user.email}</b>.{' '}
                  {sync === 'saving' ? 'Saving…' : sync === 'error' ? 'Saving failed; it will try again on the next change.' : 'Your house is saved to your account.'}
                </span>
              </p>
              <button className="ghost small" onClick={() => void signOut()}>
                <LogOut size={15} strokeWidth={2.25} aria-hidden /> Sign out
              </button>
            </>
          ) : sent ? (
            <p className="account-status">
              <Mail size={18} strokeWidth={2} aria-hidden /> Check {email} for a sign-in link. Open it in this browser and your house comes along.
            </p>
          ) : (
            <>
              <p className="account-lede">
                {signInOnly && !profile
                  ? "We'll email you a link. Open it and the house saved to your account comes back, photos and voice notes too."
                  : `Sign in to keep ${profile ? 'your house' : 'a house'} on every device. Your photos and voice notes come too.`}
              </p>
              {googleEnabled && (
                <button className="google" onClick={() => void signInWithGoogle().catch((e: Error) => setError(e.message))}>
                  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                    <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.7Z" />
                    <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
                    <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
                    <path fill="#EA4335" d="M12 4.8c1.7 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.8 3.6-4.9 6.7-4.9Z" />
                  </svg>
                  Continue with Google
                </button>
              )}
              <form
                className="account-email"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (email.includes('@')) void send()
                }}
              >
                <input type="email" required value={email} placeholder="you@example.com" autoComplete="email" aria-label="Email" onChange={(e) => setEmail(e.target.value)} />
                <button type="submit" disabled={busy}>
                  {busy ? 'Sending…' : 'Email me a link'}
                </button>
              </form>
            </>
          )}
          {error && <p className="account-error">{error}</p>}
        </section>

        {!signInOnly && <div className="modal-actions spread">
          <button className="ghost small" onClick={onSample}>
            Visit the sample house
          </button>
          <button className="ghost small danger" onClick={onNewHouse}>
            Start a new house
          </button>
        </div>}
      </div>
    </div>
  )
}

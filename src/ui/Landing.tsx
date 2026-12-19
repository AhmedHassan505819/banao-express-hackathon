import { ArrowRight, BookHeart, Gift, Hourglass, Image as ImageIcon, LogIn, Map as MapIcon, Sparkle } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { cam } from '../cam'
import { cloudEnabled, useAccount } from '../cloud'
import { boxImage, keepsakeUrl } from '../memories'
import { useStore } from '../store'
import { mascot } from './icons'
import './landing.css'

/** While the landing or onboarding is up, the room behind turns slowly, like someone looking around. */
export function useDrift(on: boolean) {
  useEffect(() => {
    if (!on || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const t0 = performance.now()
    const base = cam.targetYaw
    const tick = (t: number) => {
      const s = (t - t0) / 1000
      cam.targetYaw = base + Math.sin(s * 0.08) * 0.55
      cam.targetPitch = -0.06 + Math.sin(s * 0.05) * 0.03
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on])
}

const MEMORIES = [
  { icon: Gift, name: 'Keepsake boxes', line: 'Photos tumble in and land where they land. Rummage through them by hand.', art: boxImage('shoebox'), tilt: -3 },
  { icon: BookHeart, name: 'Diaries', line: 'Write straight onto the page, tape in a photo, turn the page.', art: keepsakeUrl('letter'), tilt: 2 },
  { icon: Hourglass, name: 'Time capsules', line: 'Hold to seal. It stays locked until the day you chose.', art: keepsakeUrl('token'), tilt: -1.5 },
  { icon: ImageIcon, name: 'Photo frames', line: 'Drop in a picture and watch it develop.', art: keepsakeUrl('instant'), tilt: 3 },
  { icon: Sparkle, name: 'Memory jars', line: 'Voice notes become fireflies. Tap one to hear it again.', art: keepsakeUrl('cassette'), tilt: -2.5 },
]

const PLAN = [
  ['#ffe4ec', '#e3f4e8', null],
  ['#f1e4cf', '#e2eefc', '#eee6fb'],
  [null, '#ffe9dc', null],
] as const

export function Landing({ loading, progress, onBuild, onEnter, onSample, onSignIn }: {
  loading: boolean
  progress: number
  onBuild: () => void
  onEnter: () => void
  onSample: () => void
  onSignIn: () => void
}) {
  const profile = useStore((s) => s.profile)
  const user = useAccount((s) => s.user)
  const scroller = useRef<HTMLDivElement>(null)
  useDrift(true)

  const primary = profile ? (
    <button className="lp-cta" onClick={onEnter} disabled={loading}>
      {loading ? `Opening the door… ${Math.round(progress)}%` : `Go home to ${profile.houseName}`} {!loading && <ArrowRight size={18} strokeWidth={2.5} aria-hidden />}
    </button>
  ) : (
    <button className="lp-cta" onClick={onBuild}>
      Build your house <ArrowRight size={18} strokeWidth={2.5} aria-hidden />
    </button>
  )

  return (
    <div className="landing" ref={scroller}>
      <nav className="lp-nav">
        <span className="lp-mark">
          <svg viewBox="0 0 32 32" aria-hidden>
            <path d="M5 15 16 5l11 10v12H5Z" fill="#ffe4ec" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
            <rect x="13" y="19" width="6" height="8" rx="1.5" fill="#f4a6b8" stroke="currentColor" strokeWidth="2" />
          </svg>
          Memory House
        </span>
        {cloudEnabled && !user && (
          <button className="ghost small" onClick={onSignIn}>
            <LogIn size={15} strokeWidth={2.25} aria-hidden /> Sign in
          </button>
        )}
        {user && <span className="lp-user">Signed in as {user.name}</span>}
      </nav>

      <section className="lp-hero">
        <div className="lp-copy">
          <p className="lp-eyebrow">{profile ? `Welcome back, ${profile.name}` : 'A memory palace you can hold'}</p>
          <h1>
            Build a house for <em>everything</em> you want to remember.
          </h1>
          <p className="lp-lede">
            Room by room, box by box. Drop in photos and voice notes, write in a diary, seal letters for later. Mochi keeps
            the place warm while you're away.
          </p>
          <div className="lp-actions">
            {primary}
            <button className="ghost lp-second" onClick={profile ? onBuild : onSample} disabled={!profile && loading}>
              {profile ? 'Start a new house' : loading ? `Loading the sample… ${Math.round(progress)}%` : 'Peek at a sample house'}
            </button>
          </div>
          <p className="lp-note">
            {cloudEnabled
              ? 'Free. No account needed to start; sign in to keep your house on every device.'
              : 'Free, no account needed. Your house is saved in this browser.'}
          </p>
        </div>
        <div className="lp-peek" aria-hidden>
          <span className="lp-scribble">a real room, live. this could be yours</span>
          <svg className="lp-arrow" viewBox="0 0 120 60">
            <path d="M6 10c30 2 62 10 92 36" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="m88 46 11 1-3-11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <img className="lp-mochi" src={mascot('mochi-wave')} alt="Mochi, the house spirit, waving" />
        <button className="lp-scroll" onClick={() => scroller.current?.scrollTo({ top: innerHeight * 0.92, behavior: 'smooth' })}>
          What's inside
        </button>
      </section>

      <section className="lp-sheet">
        <div className="lp-section lp-kinds">
          <header>
            <h2>Every memory opens its own way</h2>
            <p>Not one more notes app. Each keepsake asks to be handled differently, the way real ones do.</p>
          </header>
          <ul className="lp-cards">
            {MEMORIES.map(({ icon: Icon, name, line, art, tilt }) => (
              <li key={name} className="lp-card" style={{ rotate: `${tilt}deg` }}>
                <img src={art} alt="" loading="lazy" />
                <h3>
                  <Icon size={17} strokeWidth={2.25} aria-hidden /> {name}
                </h3>
                <p>{line}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="lp-section lp-mochi-band">
          <img src={mascot('mochi-heart')} alt="" loading="lazy" />
          <div>
            <h2>Mochi lives here too</h2>
            <p>
              A little house spirit who wanders your rooms, naps in the sunbeams and comes running when you call. Pet it,
              feed it, play fetch, or ask it to dig up a memory you'd forgotten. The more time you spend together, the more
              tricks it learns.
            </p>
          </div>
        </div>

        <div className="lp-section lp-plan">
          <div className="lp-mini-plan" aria-hidden>
            {PLAN.flat().map((c, i) => (
              <span key={i} className={c ? 'room' : 'lot'} style={c ? { background: c } : undefined} />
            ))}
          </div>
          <div>
            <h2>
              <MapIcon size={22} strokeWidth={2.25} aria-hidden /> Your house, your floor plan
            </h2>
            <p>
              Start with one room. Add a bedroom for the everyday, an attic for the things you can't throw away, a sunroom for
              summers. Pick the colours and wallpaper. Doors appear wherever two rooms meet.
            </p>
          </div>
        </div>

        <div className="lp-final">
          <h2>{profile ? 'Your house is waiting.' : 'Your first room is one click away.'}</h2>
          {primary}
          <p className="lp-foot">Made with Blender and three.js for the Banao Express hackathon.</p>
        </div>
      </section>
    </div>
  )
}

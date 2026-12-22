import { Accessibility, ArrowDown, ArrowRight, LogIn } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { calm, useAccess } from '../a11y'
import { cam } from '../cam'
import { cloudEnabled, useAccount } from '../cloud'
import { keepsakeUrl, type MemoryKind } from '../memories'
import { PETS, usePet } from '../pet'
import { useStore } from '../store'
import { endTour, faceWindow, followPet, showKind } from '../tour'
import './landing.css'

/** While nothing in particular is being shown, the room behind turns slowly, like someone looking around. */
export function useDrift(on: boolean) {
  useEffect(() => {
    if (!on || calm()) return
    let raf = 0
    const t0 = performance.now()
    const base = cam.targetYaw
    const tick = (t: number) => {
      const s = (t - t0) / 1000
      cam.targetYaw = base + Math.sin(s * 0.08) * 0.45
      cam.targetPitch = -0.06 + Math.sin(s * 0.05) * 0.03
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on])
}

type Stop = { id: string; kind: MemoryKind | 'pet'; title: string; body: string; side: 1 | -1 }

/** The tour: each stop turns the camera to the real thing in the room behind the page. */
const STOPS: Stop[] = [
  {
    id: 'box',
    kind: 'box',
    title: 'A box you can rummage through',
    body: "Add a photo and watch it fall in, landing on top of last summer's tickets. Every photo becomes a polaroid, every voice note a cassette. Dig through the pile by hand to find them again.",
    side: -1,
  },
  {
    id: 'diary',
    kind: 'diary',
    title: 'A diary with real pages',
    body: 'Write straight onto the paper, stamp the mood of the day, tape in a photo, and turn the page when you are done.',
    side: 1,
  },
  {
    id: 'frame',
    kind: 'frame',
    title: 'Photos that develop',
    body: 'Drop a picture into a frame and watch it come up out of the grey, like an instant photo on a summer afternoon.',
    side: -1,
  },
  {
    id: 'pet',
    kind: 'pet',
    title: 'And a pet who lives here',
    body: "Dango the puppy or Miso the kitten, you choose. They nap in the sunbeam, race after the ball you throw, eat treats crumb by crumb, and sniff out a memory you'd forgotten. The closer you get, the more tricks they learn.",
    side: 1,
  },
]

function NameForm({ onBuild, cta = 'Start my house' }: { onBuild: (name: string) => void; cta?: string }) {
  const [name, setName] = useState('')
  return (
    <form
      className="lp-form"
      onSubmit={(e) => {
        e.preventDefault()
        onBuild(name.trim())
      }}
    >
      <label className="lp-field">
        <span>Your name</span>
        <input value={name} maxLength={30} autoComplete="given-name" placeholder="What should we call you?" onChange={(e) => setName(e.target.value)} />
      </label>
      <button className="lp-cta" type="submit">
        {cta} <ArrowRight size={18} strokeWidth={2.5} aria-hidden />
      </button>
    </form>
  )
}

export function Landing({ loading, progress, onBuild, onEnter, onSample, onSignIn }: {
  loading: boolean
  progress: number
  onBuild: (name?: string) => void
  onEnter: () => void
  onSample: () => void
  onSignIn: () => void
}) {
  const profile = useStore((s) => s.profile)
  const chosen = usePet((s) => s.chosen)
  const user = useAccount((s) => s.user)
  const scroller = useRef<HTMLDivElement>(null)
  const [stop, setStop] = useState<string | null>(null)
  const [shown, setShown] = useState<Record<string, boolean>>({})
  useDrift(stop === null)

  useEffect(() => faceWindow(), [])

  // the stop whose caption is in the middle of the screen drives the camera
  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.stop!
          if (e.isIntersecting) setStop(id)
          else setStop((cur) => (cur === id ? null : cur))
        }
      },
      { root, rootMargin: '-45% 0px -45% 0px' },
    )
    root.querySelectorAll('[data-stop]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (loading) return
    const s = STOPS.find((x) => x.id === stop)
    if (!s) return endTour()
    if (s.kind === 'pet') {
      usePet.getState().act('come')
      return followPet(s.side)
    }
    const found = showKind(s.kind, s.side)
    setShown((m) => ({ ...m, [s.id]: found }))
  }, [stop, loading])

  useEffect(() => () => useStore.getState().setShowcase(null), [])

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
        <button className="lp-link lp-access" onClick={() => useAccess.getState().change({ open: true })}>
          <Accessibility size={16} strokeWidth={2.25} aria-hidden /> <span>Accessibility</span>
        </button>
        {cloudEnabled && !user && (
          <button className="lp-link" onClick={onSignIn}>
            <LogIn size={15} strokeWidth={2.25} aria-hidden /> Sign in
          </button>
        )}
        {user && <span className="lp-user">Signed in as {user.name}</span>}
      </nav>

      <section className="lp-hero">
        <div className="lp-copy">
          {profile ? (
            <>
              <h1>
                Welcome back, <em>{profile.name || 'friend'}</em>.
              </h1>
              <p className="lp-lede">
                {profile.houseName} is just as you left it. {PETS[chosen].name} has probably been napping in the sunbeam.
              </p>
              <div className="lp-actions">
                <button className="lp-cta" onClick={onEnter} disabled={loading}>
                  {loading ? `Opening the door… ${Math.round(progress)}%` : 'Go home'} {!loading && <ArrowRight size={18} strokeWidth={2.5} aria-hidden />}
                </button>
                <button className="lp-link" onClick={() => onBuild()}>
                  Start a new house instead
                </button>
              </div>
              {cloudEnabled && !user && (
                <p className="lp-note lp-back">
                  <button className="lp-link inline" onClick={onSignIn}>
                    Sign in
                  </button>{' '}
                  to keep it safe and open it on any device.
                </p>
              )}
            </>
          ) : (
            <>
              <h1>
                Build a house for <em>everything</em> you want to remember.
              </h1>
              <p className="lp-lede">
                Room by room, box by box. Drop in photos and voice notes, write in a diary, seal letters for later. It's
                all yours, and it all stays put.
              </p>
              <NameForm onBuild={onBuild} />
              <p className="lp-note">
                Free, no account needed.{' '}
                <button className="lp-link inline" onClick={onSample} disabled={loading}>
                  {loading ? `Loading the sample house… ${Math.round(progress)}%` : 'Or look around a sample house first'}
                </button>
              </p>
              {cloudEnabled && !user && (
                <p className="lp-note lp-back">
                  Been here before?{' '}
                  <button className="lp-link inline" onClick={onSignIn}>
                    Sign in and your house comes back
                  </button>
                </p>
              )}
            </>
          )}
        </div>
        <span className="lp-scribble" aria-hidden>
          a real room, live
          <svg viewBox="0 0 120 60">
            <path d="M6 10c30 2 62 10 92 36" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
            <path d="m88 46 11 1-3-11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <button className="lp-scroll" onClick={() => scroller.current?.scrollTo({ top: innerHeight * 0.85, behavior: 'smooth' })}>
          Take the tour <ArrowDown size={15} strokeWidth={2.5} aria-hidden />
        </button>
      </section>

      <div className="lp-tour">
        {STOPS.map((s) => (
          <section key={s.id} className={`lp-stop ${s.side < 0 ? 'left' : 'right'}${stop === s.id ? ' on' : ''}`} data-stop={s.id}>
            <div className="lp-caption">
              <h2>{s.title}</h2>
              <p>{s.body}</p>
              {s.kind !== 'pet' && shown[s.id] === false && <p className="lp-aside">There isn't one in this room yet; you'll make your own.</p>}
            </div>
          </section>
        ))}
      </div>

      <section className="lp-sheet">
        <div className="lp-more">
          <h2>Two more ways to keep things</h2>
          <div className="lp-pair">
            <div>
              <img src={keepsakeUrl('token')} alt="" loading="lazy" />
              <h3>Time capsules</h3>
              <p>Fill one with letters to your future self, choose the day it opens, then press and hold to seal it. Until then, you can only shake it.</p>
            </div>
            <div>
              <img src={keepsakeUrl('cassette')} alt="" loading="lazy" />
              <h3>Memory jars</h3>
              <p>Hold to record a laugh, a goodnight, a song. Each voice note becomes a firefly in the jar. Tap one to hear it again.</p>
            </div>
          </div>
        </div>

        <div className="lp-plan">
          <div className="lp-mini-plan" aria-hidden>
            {['#ffe4ec', '#e3f4e8', null, '#f1e4cf', '#e2eefc', '#eee6fb', null, '#ffe9dc', null].map((c, i) => (
              <span key={i} className={c ? 'room' : 'lot'} style={c ? { background: c } : undefined} />
            ))}
          </div>
          <div>
            <h2>Your house, your floor plan</h2>
            <p>
              Start with one room. Add a bedroom for the everyday, an attic for the things you can't throw away, a sunroom
              for summers. Pick the colours and the wallpaper. Doors appear wherever two rooms meet.
            </p>
          </div>
        </div>

        <div className="lp-final">
          <h2>{profile ? 'Your house is waiting.' : 'Your first room is one name away.'}</h2>
          {profile ? (
            <button className="lp-cta" onClick={onEnter} disabled={loading}>
              Go home <ArrowRight size={18} strokeWidth={2.5} aria-hidden />
            </button>
          ) : (
            <NameForm onBuild={onBuild} />
          )}
          <p className="lp-foot">Made with Blender and three.js for the Banao Express hackathon.</p>
        </div>
      </section>
    </div>
  )
}

import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import gsap from 'gsap'
import { Accessibility, Map as MapIcon, Share2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PCFShadowMap } from 'three'
import { useAccess } from './a11y'
import { putDown } from './roomActions'
import { initCloud, useAccount } from './cloud'
import { prefetchHouse } from './prefetch'
import { loadVisit } from './share'
import { VISIT } from './visit'
import { BurnFlash, VisitDoor } from './ui/Visit'
import { ShareDialog } from './ui/ShareDialog'
import { SleepOverlay } from './ui/Sleep'
import { useQuality } from './quality'
import { Experience } from './components/Experience'
import { useStore, type Saved } from './store'
import { faceWindow } from './tour'
import { arrive } from './travel'
import { AccessMenu } from './ui/AccessMenu'
import { AccountDialog } from './ui/Account'
import { Announcer } from './ui/Announcer'
import { RecallCard, resetRecall } from './ui/RecallCard'
import { RoomList } from './ui/RoomList'
import { Coach, resetCoach } from './ui/Coach'
import { ConfirmDialog, confirmDialog } from './ui/Confirm'
import { CreateMemory } from './ui/CreateMemory'
import { HousePlan } from './ui/HousePlan'
import { Landing } from './ui/Landing'
import { MemoryPanel } from './ui/MemoryPanel'
import { Onboarding } from './ui/Onboarding'
import { PetMenu } from './ui/PetMenu'
import { SkyMenu } from './ui/SkyMenu'
import { SoundToggle } from './ui/SoundToggle'

type Mode = 'landing' | 'onboarding' | 'house' | 'visit'

const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export default function App() {
  const [mode, setMode] = useState<Mode>(VISIT ? 'visit' : 'landing')
  const [sharing, setSharing] = useState(false)
  const [visit, setVisit] = useState<'loading' | 'ready' | 'missing'>('loading')

  // opened from a share link: fetch that house (kept apart from this browser's own)
  useEffect(() => {
    if (!VISIT) return
    document.body.classList.add('visiting')
    loadVisit().then(
      (ok) => setVisit(ok ? 'ready' : 'missing'),
      () => setVisit('missing'),
    )
  }, [])
  const [account, setAccount] = useState(false)
  const [firstName, setFirstName] = useState('')
  const before = useRef<Saved | null>(null) // the house as it was, in case onboarding is abandoned
  const { active, progress } = useProgress()
  const loadingNow = active || progress < 100
  // the first room being ready is what counts; later background fetches shouldn't bring the loader back
  const [booted, setBooted] = useState(false)
  useEffect(() => {
    if (!loadingNow && !booted) setBooted(true)
  }, [loadingNow, booted])
  const loading = booted ? false : loadingNow
  const low = useQuality((s) => s.low)
  const dropQuality = useQuality((s) => s.drop)
  const houseRoom = useStore((s) => s.room)
  const houseRooms = useStore((s) => s.rooms)
  const roomName = useStore((s) => s.rooms[s.room]?.name ?? '')
  const houseName = useStore((s) => s.profile?.houseName ?? 'Sample house')
  const phase = useStore((s) => s.phase)
  const plan = useStore((s) => s.plan)
  const heldTitle = useStore((s) => (s.held ? s.memories[s.held]?.title : null))
  const user = useAccount((s) => s.user)
  const visitOwner = useStore((s) => s.profile?.name ?? '')

  useEffect(() => void initCloud(), [])

  // the real page is here: let the static first screen from index.html go
  useEffect(() => {
    const shell = document.getElementById('shell')
    if (!shell) return
    document.documentElement.dataset.shelled = ''
    shell.classList.add('gone')
    const id = setTimeout(() => shell.remove(), 450)
    return () => clearTimeout(id)
  }, [])

  // with the first room on screen, fetch the rest of the house in the background (not mid-onboarding,
  // where the room previews need the bandwidth)
  useEffect(() => {
    if (!booted || mode === 'onboarding') return
    const id = setTimeout(prefetchHouse, 800)
    return () => clearTimeout(id)
  }, [booted, mode, houseRoom, houseRooms])

  // once inside, fetch the keepsake box (it carries the physics engine) while nothing else is happening;
  // phones and data savers wait until a box is opened, since it's most of a megabyte
  useEffect(() => {
    if (mode !== 'house') return
    const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    if (save || useQuality.getState().low) return
    const id = setTimeout(() => void import('./ui/memory/BoxRummage'), 2500)
    return () => clearTimeout(id)
  }, [mode])

  /** Fade to paper, change what's behind it, fade back in with the room's name. */
  const cut = (change: () => void) =>
    gsap
      .timeline()
      .to('#fade', { opacity: 1, duration: 0.45, ease: 'power1.in' })
      .call(() => {
        useStore.getState().setShowcase(null)
        change()
        faceWindow()
        arrive()
      })

  const build = async (name = '') => {
    const st = useStore.getState()
    if (st.profile) {
      const ok = await confirmDialog({
        title: 'Start a new house?',
        body: `${st.profile.houseName} and everything in it will be replaced. This can't be undone.`,
        yes: 'Start over',
        danger: true,
      })
      if (!ok) return
    }
    before.current = { profile: st.profile, room: st.room, rooms: st.rooms, memories: st.memories, held: null }
    st.setShowcase(null)
    setFirstName(name)
    setAccount(false)
    setMode('onboarding')
  }

  const abandon = () => {
    if (before.current) useStore.getState().hydrate(before.current)
    before.current = null
    setMode('landing')
  }

  const movedIn = () => {
    before.current = null
    resetCoach()
    cut(() => setMode('house'))
  }

  const sample = () => {
    setAccount(false)
    cut(() => {
      useStore.getState().loadSample()
      resetRecall()
      setMode('house')
    })
  }

  const enter = () => cut(() => {
    useStore.getState().setShowcase(null)
    setMode('house')
  })

  const openPlan = () => {
    const st = useStore.getState()
    if (st.phase === 'idle') st.setPlan(st.plan === 'closed' ? 'view' : 'closed')
  }

  useEffect(() => {
    if (mode !== 'house') return
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      if (e.key === 'm' || e.key === 'M') openPlan()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [mode])

  const inHouse = mode === 'house'

  return (
    <>
      <Canvas
        flat
        shadows={{ type: PCFShadowMap }}
        dpr={low ? [1, 1.5] : [1, 1.75]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 62, near: 0.05, far: 40 }}
        role="img"
        aria-label={`3D view of the ${roomName}`}
      >
        {/* step down for good if the frame rate keeps sagging */}
        <PerformanceMonitor flipflops={2} onDecline={dropQuality} />
        <RestBehindMemory />
        <Experience live={inHouse} />
      </Canvas>

      {inHouse && (
        <>
          <header className="hud-top">
            <RoomList />
            <div className="hud-actions">
              <SkyMenu />
              <SoundToggle />
              <button className="ghost icon access-btn" onClick={() => useAccess.getState().change({ open: true })} aria-label="Accessibility and privacy" title="Accessibility and privacy">
                <Accessibility size={16} strokeWidth={2.25} aria-hidden />
              </button>
              {!VISIT && (
                <button className="ghost share-btn" onClick={() => setSharing(true)} aria-label="Share your house" title="Share your house">
                  <Share2 size={16} strokeWidth={2.25} aria-hidden /> <span className="plan-label">Share</span>
                </button>
              )}
              <button className="ghost plan-btn" onClick={openPlan} disabled={phase !== 'idle'} aria-keyshortcuts="M" aria-label="House plan" title="House plan">
                <MapIcon size={16} strokeWidth={2.25} aria-hidden /> <span className="plan-label">House plan</span>
              </button>
              {VISIT ? (
                <a className="ghost-link own-house" href="/">
                  Build your own
                </a>
              ) : (
                <button className="ghost house-btn" onClick={() => setAccount(true)} aria-label={`${houseName}: your house and account`}>
                  <span className="house-initial" aria-hidden data-initial={(user?.name ?? houseName).slice(0, 1).toUpperCase()} />
                  <span className="house-name">{houseName}</span>
                </button>
              )}
            </div>
          </header>

          {phase !== 'inspecting' && plan === 'closed' && (
            <footer className="hud-bottom">
              {heldTitle ? (
                <span className="held">
                  <span className="held-words">
                    Carrying <b>{heldTitle}</b>. Click any glowing spot to put it down, here or in another room
                  </span>
                  <button onClick={putDown}>Put it here</button>
                </span>
              ) : (
                <span>
                  {VISIT && <b>Visiting {houseName} · </b>}
                  {TOUCH ? 'Drag to look around · Tap memories, drawers, lamps and the bed' : 'Drag or two-finger swipe to look around · Click memories, drawers, lamps, curtains and the bed'}
                </span>
              )}
            </footer>
          )}

          {!VISIT && <CreateMemory />}
          <MemoryPanel />
          <HousePlan />
          <PetMenu />
          {!VISIT && <Coach />}
          {!VISIT && <RecallCard />}
        </>
      )}

      {mode === 'visit' && <VisitDoor state={visit} houseName={houseName} owner={visitOwner} onEnter={enter} />}
      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      <BurnFlash />
      {mode === 'house' && <SleepOverlay />}
      {mode === 'landing' && (
        <Landing loading={loading} progress={progress} onBuild={build} onEnter={enter} onSample={sample} onSignIn={() => setAccount(true)} />
      )}
      {mode === 'onboarding' && <Onboarding loading={loadingNow} progress={progress} initialName={firstName} onBack={abandon} onDone={movedIn} />}
      {account && <AccountDialog signInOnly={mode === 'landing'} onClose={() => setAccount(false)} onNewHouse={() => build()} onSample={sample} />}
      <AccessMenu />
      <ConfirmDialog />
      <Announcer />

      <div className="bar top" />
      <div className="bar bottom" />
      <div id="fade" />
      <div id="roomTitle">{roomName}</div>
    </>
  )
}

/**
 * While a memory is open its own view covers the room, so the room stops drawing once the camera has
 * leaned in, and the open memory gets the whole of the phone's graphics chip. It wakes as it closes.
 */
function RestBehindMemory() {
  const open = useStore((s) => s.inspecting)
  const setFrameloop = useThree((s) => s.setFrameloop)
  useEffect(() => {
    if (!open) return void setFrameloop('always')
    const id = setTimeout(() => setFrameloop('demand'), 1400)
    return () => {
      clearTimeout(id)
      setFrameloop('always')
    }
  }, [open, setFrameloop])
  return null
}

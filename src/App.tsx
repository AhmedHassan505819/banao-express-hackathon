import { PerformanceMonitor, useProgress } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import gsap from 'gsap'
import { Map as MapIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PCFShadowMap } from 'three'
import { initCloud, useAccount } from './cloud'
import { prefetchHouse } from './prefetch'
import { useQuality } from './quality'
import { Experience } from './components/Experience'
import { useStore, type Saved } from './store'
import { faceWindow } from './tour'
import { arrive } from './travel'
import { AccountDialog } from './ui/Account'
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

type Mode = 'landing' | 'onboarding' | 'house'

const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

export default function App() {
  const [mode, setMode] = useState<Mode>('landing')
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
  const count = useStore((s) => Object.values(s.memories).filter((m) => m.room === s.room).length)
  const user = useAccount((s) => s.user)

  useEffect(() => void initCloud(), [])

  // with the first room on screen, fetch the rest of the house in the background (not mid-onboarding,
  // where the room previews need the bandwidth)
  useEffect(() => {
    if (!booted || mode === 'onboarding') return
    const id = setTimeout(prefetchHouse, 800)
    return () => clearTimeout(id)
  }, [booted, mode, houseRoom, houseRooms])

  // once inside, fetch the keepsake box (it carries the physics engine) while nothing else is happening
  useEffect(() => {
    if (mode !== 'house') return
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
      >
        {/* step down for good if the frame rate keeps sagging */}
        <PerformanceMonitor flipflops={2} onDecline={dropQuality} />
        <Experience live={inHouse} />
      </Canvas>

      {inHouse && (
        <>
          <header className="hud-top">
            <span className="room-chip">
              {roomName}
              <small>{count === 1 ? '1 memory' : `${count} memories`}</small>
            </span>
            <div className="hud-actions">
              <SkyMenu />
              <SoundToggle />
              <button className="ghost plan-btn" onClick={openPlan} disabled={phase !== 'idle'} aria-keyshortcuts="M" aria-label="House plan" title="House plan">
                <MapIcon size={16} strokeWidth={2.25} aria-hidden /> <span className="plan-label">House plan</span>
              </button>
              <button className="ghost house-btn" onClick={() => setAccount(true)} aria-label={`${houseName}: your house and account`}>
                <span className="house-initial" aria-hidden>
                  {(user?.name ?? houseName).slice(0, 1).toUpperCase()}
                </span>
                <span className="house-name">{houseName}</span>
              </button>
            </div>
          </header>

          {phase !== 'inspecting' && plan === 'closed' && (
            <footer className="hud-bottom">
              {heldTitle ? (
                <span className="held">
                  Carrying <b>{heldTitle}</b>. Click any glowing spot to put it down, here or in another room
                </span>
              ) : (
                <span>{TOUCH ? 'Drag to look around · Tap a memory to open it · Tap Mochi to play' : 'Drag to look around · Click a memory to open it · Click Mochi to play'}</span>
              )}
            </footer>
          )}

          <CreateMemory />
          <MemoryPanel />
          <HousePlan />
          <PetMenu />
          <Coach />
        </>
      )}

      {mode === 'landing' && (
        <Landing loading={loading} progress={progress} onBuild={build} onEnter={enter} onSample={sample} onSignIn={() => setAccount(true)} />
      )}
      {mode === 'onboarding' && <Onboarding loading={loadingNow} progress={progress} initialName={firstName} onBack={abandon} onDone={movedIn} />}
      {account && <AccountDialog onClose={() => setAccount(false)} onNewHouse={() => build()} onSample={sample} />}
      <ConfirmDialog />

      <div className="bar top" />
      <div className="bar bottom" />
      <div id="fade" />
      <div id="roomTitle">{roomName}</div>
    </>
  )
}

import { useProgress } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { Map as MapIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cam, EYE } from './cam'
import { Experience } from './components/Experience'
import { useStore } from './store'
import { ConfirmDialog, confirmDialog } from './ui/Confirm'
import { CreateMemory } from './ui/CreateMemory'
import { HousePlan } from './ui/HousePlan'
import { mascot } from './ui/icons'
import { MemoryPanel } from './ui/MemoryPanel'

function resetCamera() {
  cam.pos.set(0, EYE, 0)
  cam.targetYaw = cam.yaw = 0
  cam.targetPitch = cam.pitch = 0
}

export default function App() {
  const [started, setStarted] = useState(false)
  const { active, progress } = useProgress()
  const loading = active || progress < 100
  const roomName = useStore((s) => s.rooms[s.room]?.name ?? '')
  const phase = useStore((s) => s.phase)
  const plan = useStore((s) => s.plan)
  const heldTitle = useStore((s) => (s.held ? s.memories[s.held]?.title : null))
  const count = useStore((s) => Object.values(s.memories).filter((m) => m.room === s.room).length)

  const reset = async () => {
    const ok = await confirmDialog({
      title: 'Go back to the demo house?',
      body: 'The furnished demo house and its memories come back. Rooms and memories you made will be removed.',
      yes: 'Reset',
      danger: true,
    })
    if (!ok) return
    useStore.getState().reset()
    resetCamera()
  }

  const buildOwn = async () => {
    const ok = await confirmDialog({
      title: 'Start your own house?',
      body: 'You begin with one empty room and add the rest on the house plan. The demo house can be brought back any time with Reset.',
      yes: 'Start building',
    })
    if (!ok) return
    const st = useStore.getState()
    st.newHouse('living')
    resetCamera()
    setStarted(true)
    st.setPlan('edit')
  }

  const openPlan = () => {
    const st = useStore.getState()
    if (st.phase === 'idle') st.setPlan(st.plan === 'closed' ? 'view' : 'closed')
  }

  useEffect(() => {
    if (!started) return
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return
      if (e.key === 'm' || e.key === 'M') openPlan()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [started])

  return (
    <>
      <Canvas
        flat
        shadows="soft"
        dpr={[1, 1.75]}
        gl={{ antialias: false, powerPreference: 'high-performance' }}
        camera={{ fov: 62, near: 0.05, far: 40 }}
      >
        <Experience />
      </Canvas>

      <header className="hud-top">
        <span className="room-chip">
          {roomName}
          <small>{count === 1 ? '1 memory' : `${count} memories`}</small>
        </span>
        <div className="hud-actions">
          <button className="ghost" onClick={openPlan} disabled={phase !== 'idle'} aria-keyshortcuts="M">
            <MapIcon size={16} strokeWidth={2.25} aria-hidden /> House plan
          </button>
          <button className="ghost" onClick={reset}>
            Reset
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
            <span>Drag to look around · Click a memory to open it · Click a door, or open the house plan, to change rooms</span>
          )}
        </footer>
      )}

      <CreateMemory />
      <MemoryPanel />
      <HousePlan />
      <ConfirmDialog />

      <div className="bar top" />
      <div className="bar bottom" />
      <div id="fade" />
      <div id="roomTitle">{roomName}</div>

      {!started && (
        <div className="intro">
          <img className="intro-mascot" src={mascot('magpie-wave')} alt="" />
          <h1>Memory House</h1>
          <p>
            A memory palace you can walk through. Keep photos and keepsakes in boxes, write in your diary, and seal time
            capsules that only open on the day you choose. Then design the house itself, room by room.
          </p>
          <div className="intro-actions">
            <button onClick={() => setStarted(true)} disabled={loading}>
              {loading ? `Unpacking boxes… ${Math.round(progress)}%` : 'Step inside'}
            </button>
            <button className="ghost" onClick={buildOwn} disabled={loading}>
              Build my own house
            </button>
          </div>
        </div>
      )}
    </>
  )
}

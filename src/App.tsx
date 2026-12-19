import { useProgress } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useState } from 'react'
import { cam, EYE } from './cam'
import { Experience } from './components/Experience'
import { ROOMS } from './rooms'
import { useStore } from './store'
import { ConfirmDialog, confirmDialog } from './ui/Confirm'
import { CreateMemory } from './ui/CreateMemory'
import { MemoryPanel } from './ui/MemoryPanel'

export default function App() {
  const [started, setStarted] = useState(false)
  const { active, progress } = useProgress()
  const loading = active || progress < 100
  const room = useStore((s) => s.room)
  const phase = useStore((s) => s.phase)
  const heldTitle = useStore((s) => (s.held ? s.memories[s.held]?.title : null))
  const count = useStore((s) => Object.values(s.memories).filter((m) => m.room === s.room).length)

  const reset = async () => {
    const ok = await confirmDialog({ title: 'Reset the house?', body: 'Everything goes back to the demo memories. Memories you made will be removed.', yes: 'Reset', danger: true })
    if (!ok) return
    useStore.getState().reset()
    cam.pos.set(0, EYE, 0)
    cam.targetYaw = cam.yaw = 0
    cam.targetPitch = cam.pitch = 0
  }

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
          {ROOMS[room].name}
          <small>{count === 1 ? '1 memory' : `${count} memories`}</small>
        </span>
        <button className="ghost" onClick={reset}>
          Reset house
        </button>
      </header>

      {phase !== 'inspecting' && (
        <footer className="hud-bottom">
          {heldTitle ? (
            <span className="held">
              Carrying <b>{heldTitle}</b>. Click any glowing spot to put it down, here or in another room
            </span>
          ) : (
            <span>Drag to look around · Click a memory to open it · Click a door to go through</span>
          )}
        </footer>
      )}

      <CreateMemory />
      <MemoryPanel />
      <ConfirmDialog />

      <div className="bar top" />
      <div className="bar bottom" />
      <div id="fade" />
      <div id="roomTitle">{ROOMS[room].name}</div>

      {!started && (
        <div className="intro">
          <h1>Memory House</h1>
          <p>
            A memory palace you can walk through. Keep photos in keepsake boxes, write in your diary, and seal time
            capsules that only open on the day you choose.
          </p>
          <button onClick={() => setStarted(true)} disabled={loading}>
            {loading ? `Unpacking boxes… ${Math.round(progress)}%` : 'Step inside'}
          </button>
        </div>
      )}
    </>
  )
}

import { useProgress } from '@react-three/drei'
import { Canvas } from '@react-three/fiber'
import { useState } from 'react'
import { cam, EYE } from './cam'
import { Experience } from './components/Experience'
import { ITEM_NAMES, ROOMS } from './rooms'
import { useStore } from './store'

export default function App() {
  const [started, setStarted] = useState(false)
  const { active, progress } = useProgress()
  const loading = active || progress < 100
  const room = useStore((s) => s.room)
  const heldName = useStore((s) => (s.held ? ITEM_NAMES[s.items[s.held].kind] : null))

  const reset = () => {
    useStore.getState().reset()
    cam.pos.set(0, EYE, 0)
    cam.targetYaw = cam.yaw = 0
    cam.targetPitch = cam.pitch = 0
  }

  return (
    <>
      <Canvas flat camera={{ fov: 65, near: 0.05, far: 40 }} dpr={[1, 2]}>
        <Experience />
      </Canvas>

      <header className="hud-top">
        <span className="room-chip">{ROOMS[room].name}</span>
        <button className="ghost" onClick={reset}>Reset house</button>
      </header>

      <footer className="hud-bottom">
        {heldName ? (
          <span className="held">Holding <b>{heldName}</b>. Click a glowing table to put it down</span>
        ) : (
          <span>Drag to look around · Click things to pick them up · Click a door to go through</span>
        )}
      </footer>

      <div className="bar top" />
      <div className="bar bottom" />
      <div id="fade" />
      <div id="roomTitle">{ROOMS[room].name}</div>

      {!started && (
        <div className="intro">
          <h1>Memory House</h1>
          <p>Keep your memories in rooms. Put away a diary, hide a time capsule in the attic.</p>
          <button onClick={() => setStarted(true)} disabled={loading}>
            {loading ? `Unpacking boxes… ${Math.round(progress)}%` : 'Step inside'}
          </button>
        </div>
      )}
    </>
  )
}

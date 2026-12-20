import { useCursor } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BackSide, CanvasTexture, Group, Mesh, MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import { BALL_R, dropBall, handAt, measureFloor, pickUpBall, placeBall, stepBall, throwBall, toy } from '../petWorld'
import { useStore } from '../store'
import { Label } from './Label'

/**
 * The pets' ball. Lying on the floor it can be clicked to pick up; held, it bobs in your hand and the
 * next click anywhere throws it there. It bounces, rolls, knocks into furniture and the pets race for it.
 */

function ballTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')!
  g.fillStyle = '#ff7f96'
  g.fillRect(0, 0, 256, 128)
  g.fillStyle = '#fff6e8'
  g.fillRect(0, 50, 256, 28)
  g.fillStyle = '#ffd25e'
  for (const [x, y] of [[40, 22], [168, 22], [104, 106], [232, 106]]) {
    g.beginPath()
    g.arc(x, y, 13, 0, Math.PI * 2)
    g.fill()
  }
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  return t
}

const ink = new MeshBasicMaterial({ color: '#3a2a4a', side: BackSide })
const hand = new Vector3()
const SPIN = new Quaternion().setFromAxisAngle(new Vector3(0.3, 1, 0).normalize(), 0.02)
const ground = new Vector3()

export function Ball() {
  const room = useStore((s) => s.room)
  const phase = useStore((s) => s.phase)
  const carrying = useStore((s) => !!s.held)
  const group = useRef<Group>(null)
  const catcher = useRef<Mesh>(null)
  const [hover, setHover] = useState(false)
  const [held, setHeld] = useState(false)
  const map = useMemo(ballTexture, [])
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const free = phase === 'idle' && !carrying
  useCursor(hover && free && !held, 'grab')

  // measure the furniture the pets walk around (again now and then: drawers open, memories arrive)
  useEffect(() => {
    const measure = () => measureFloor(scene, room)
    const first = setTimeout(measure, 300)
    const later = setTimeout(measure, 1500)
    const every = setInterval(measure, 4000)
    return () => {
      clearTimeout(first)
      clearTimeout(later)
      clearInterval(every)
    }
  }, [scene, room])

  // a fresh room: the ball is lying somewhere on the floor (once the furniture has been measured)
  useEffect(() => {
    const id = setTimeout(placeBall, 700)
    return () => clearTimeout(id)
  }, [room])

  // opening a memory or leaving the room: let go of it
  useEffect(() => {
    if (toy.mode === 'held' && !free) {
      dropBall(handAt(hand), new Vector3(0, 0.5, 0), 'you')
      setHeld(false)
    }
  }, [free])

  useEffect(() => {
    if (!held) return
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || toy.mode !== 'held') return
      dropBall(handAt(hand), new Vector3(0, 0.3, 0), 'you')
      setHeld(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [held])

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05)
    // small steps keep fast throws from passing through furniture
    const n = toy.mode === 'flying' ? 3 : 1
    for (let i = 0; i < n; i++) stepBall(dt / n)
    if (toy.mode === 'held') {
      handAt(toy.pos, Math.sin(state.clock.elapsedTime * 3) * 0.012)
      toy.rot.multiply(SPIN)
    }
    if (held !== (toy.mode === 'held')) setHeld(toy.mode === 'held')
    const g = group.current
    if (g) {
      g.position.copy(toy.pos)
      g.quaternion.copy(toy.rot)
    }
    // a click-catcher just in front of the camera while the ball is in your hand
    const c = catcher.current
    if (c) {
      c.position.copy(camera.position).add(camera.getWorldDirection(ground).multiplyScalar(0.3))
      c.quaternion.copy(camera.quaternion)
    }
  })

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6 || !free || toy.mode !== 'rest') return
    pickUpBall()
    setHeld(true)
    setHover(false)
  }

  const aim = (e: ThreeEvent<MouseEvent>) => {
    if (toy.mode !== 'held') return
    e.stopPropagation()
    if (e.delta > 6) return // that was a look around
    const { origin, direction } = e.ray
    // where the click points at the floor; above the horizon, as far as a good throw goes
    if (direction.y < -0.02) {
      const t = (BALL_R - origin.y) / direction.y
      ground.copy(origin).addScaledVector(direction, t)
    } else {
      ground.set(direction.x, 0, direction.z).normalize().multiplyScalar(3.2).add(origin)
    }
    throwBall(ground)
    setHeld(false)
  }

  return (
    <>
      <group ref={group}>
        <mesh
          castShadow
          onClick={pick}
          onPointerOver={(e) => {
            e.stopPropagation()
            setHover(true)
          }}
          onPointerOut={() => setHover(false)}
        >
          <sphereGeometry args={[BALL_R, 28, 18]} />
          <meshStandardMaterial map={map} roughness={0.45} />
        </mesh>
        <mesh scale={1.09} material={ink} raycast={() => null}>
          <sphereGeometry args={[BALL_R, 20, 14]} />
        </mesh>
        {/* a bigger, invisible target so the ball is easy to hit */}
        <mesh visible={false} onClick={pick} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)}>
          <sphereGeometry args={[BALL_R * 2.2, 10, 8]} />
        </mesh>
      </group>
      {hover && free && !held && toy.mode === 'rest' && <Label text="Throw the ball" position={[toy.pos.x, toy.pos.y + 0.32, toy.pos.z]} height={0.15} />}
      {held && (
        <mesh ref={catcher} visible={false} onClick={aim}>
          <planeGeometry args={[4, 4]} />
        </mesh>
      )}
    </>
  )
}

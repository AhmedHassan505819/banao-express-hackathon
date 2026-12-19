import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { MathUtils, type Group } from 'three'
import { DOOR_X, onWall, WALLS, type DoorDef } from '../rooms'
import { useLayout, useStore } from '../store'
import { travel } from '../travel'
import { HangingSign } from './Label'
import { Ink, Paint } from './toon'

const W = 1.2
const H = 2.3

export function Door({ door, color }: { door: DoorDef; color: string }) {
  const { rot } = WALLS[door.wall]
  const pos = onWall(door.wall, DOOR_X)
  const hinge = useRef<Group>(null)
  const [hovered, setHovered] = useState(false)
  const idle = useStore((s) => s.phase === 'idle')
  const open = useStore((s) => s.openingDoor === door.to)
  const target = useLayout(door.to)
  useCursor(hovered && idle)

  useFrame((_, dt) => {
    if (!hinge.current) return
    const want = open ? -1.7 : hovered && idle ? -0.12 : 0
    hinge.current.rotation.y = MathUtils.damp(hinge.current.rotation.y, want, open ? 3.5 : 8, dt)
  })

  if (!target) return null

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return
    setHovered(false)
    travel(door)
  }

  return (
    <group position={pos} rotation={[0, rot, 0]}>
      {/* light from the next room, seen when the door swings open */}
      <mesh position={[0, H / 2, 0.055]}>
        <planeGeometry args={[W, H]} />
        <meshBasicMaterial color={target.palette.glow} toneMapped={false} />
      </mesh>

      {/* frame */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * (W / 2 + 0.06), H / 2, 0.06]}>
          <boxGeometry args={[0.12, H + 0.12, 0.12]} />
          <Paint color="#ffffff" />
          <Ink thickness={0.012} />
        </mesh>
      ))}
      <mesh position={[0, H + 0.06, 0.06]}>
        <boxGeometry args={[W + 0.24, 0.12, 0.12]} />
        <Paint color="#ffffff" />
        <Ink thickness={0.012} />
      </mesh>

      {/* panel on a hinge at its left edge */}
      <group ref={hinge} position={[-W / 2, 0, 0.09]}>
        <group
          position={[W / 2, H / 2, 0]}
          onClick={click}
          onPointerOver={(e) => (e.stopPropagation(), setHovered(true))}
          onPointerOut={() => setHovered(false)}
        >
          <mesh>
            <boxGeometry args={[W, H, 0.06]} />
            <Paint color={color} roughness={0.55} emissive={hovered && idle ? '#3a2410' : '#000000'} />
            <Ink thickness={0.012} />
          </mesh>
          {[0.45, -0.35].map((y) => (
            <mesh key={y} position={[0, y, 0.035]}>
              <boxGeometry args={[W * 0.7, 0.75, 0.02]} />
              <Paint color={color} />
              <Ink thickness={0.006} />
            </mesh>
          ))}
          <mesh position={[W / 2 - 0.15, -0.05, 0.07]}>
            <sphereGeometry args={[0.05, 16, 12]} />
            <Paint color="#f6c453" />
            <Ink thickness={0.006} />
          </mesh>
          {/* the next room's name, on a little board hung over the upper panel */}
          <HangingSign text={target.room.name} position={[0, 0.86, 0.05]} height={0.3} maxWidth={W * 0.82} swing={hovered && idle ? 1 : 0.15} />
        </group>
      </group>
    </group>
  )
}

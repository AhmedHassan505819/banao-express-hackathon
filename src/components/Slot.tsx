import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import type { Mesh } from 'three'
import type { RoomId, Vec3 } from '../rooms'
import { useStore } from '../store'
import { Model } from './Model'

/** A little round table. While you hold something, empty tables show a glowing ring you can click. */
export function Slot({ room, index, position, color }: { room: RoomId; index: number; position: Vec3; color: string }) {
  const [x, y, z] = position // y is the table-top height (the Blender table is built for 0.8)
  const ring = useRef<Mesh>(null)
  const [hovered, setHovered] = useState(false)
  const empty = useStore((s) => !Object.values(s.items).some((i) => i.room === room && i.slot === index))
  const canPlace = useStore((s) => !!s.held && s.phase === 'idle') && empty
  useCursor(hovered && canPlace)

  useFrame((state) => {
    if (!ring.current) return
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.06
    ring.current.scale.setScalar(hovered ? 1.15 : pulse)
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return
    useStore.getState().place(room, index)
  }

  return (
    <group position={[x, 0, z]}>
      <Model name="side_table" accent={color} />

      {canPlace && (
        <>
          <mesh ref={ring} position={[0, y + 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.24, 0.32, 40]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={hovered ? 1 : 0.75} />
          </mesh>
          <mesh
            position={[0, y + 0.25, 0]}
            onClick={click}
            onPointerOver={(e) => (e.stopPropagation(), setHovered(true))}
            onPointerOut={() => setHovered(false)}
          >
            <cylinderGeometry args={[0.45, 0.45, 0.5, 16]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </>
      )}
    </group>
  )
}

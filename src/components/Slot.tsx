import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { MathUtils, type Group, type Mesh } from 'three'
import type { RoomId, SlotDef } from '../rooms'
import { useStore } from '../store'
import { Model } from './Model'

/** A spot for a memory. While carrying one, empty spots show a glowing ring you can click. */
export function Slot({ room, index, slot, color }: { room: RoomId; index: number; slot: SlotDef; color: string }) {
  const [x, y, z] = slot.pos
  const s = slot.scale ?? 1
  const ring = useRef<Mesh>(null)
  const [hovered, setHovered] = useState(false)
  const empty = useStore((st) => !Object.values(st.memories).some((m) => m.room === room && m.slot === index))
  const canPlace = useStore((st) => !!st.held && st.phase === 'idle') && empty
  useCursor(hovered && canPlace)
  // a side table only stands there while something rests on it, or while you carry a memory looking for a spot
  const table = useRef<Group>(null)
  const showTable = !!slot.table && (!empty || canPlace)

  useFrame((state, dt) => {
    if (table.current) {
      const want = showTable ? 1 : 0
      const k = MathUtils.damp(table.current.scale.y, want, 9, dt)
      table.current.scale.set(1, k < 0.01 ? 0.0001 : k, 1)
      table.current.visible = k > 0.01
    }
    if (!ring.current) return
    const pulse = 1 + Math.sin(state.clock.elapsedTime * 4) * 0.06
    ring.current.scale.setScalar((hovered ? 1.15 : pulse) * s)
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return
    useStore.getState().place(room, index)
  }

  return (
    <group position={[x, 0, z]}>
      {slot.table && (
        <group ref={table} scale={[1, showTable ? 1 : 0.0001, 1]} visible={showTable}>
          <Model name="side_table" accent={color} />
        </group>
      )}
      {canPlace && (
        <>
          <mesh ref={ring} position={[0, y + 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.24, 0.32, 48]} />
            <meshBasicMaterial color="#fff6d8" transparent opacity={hovered ? 1 : 0.8} toneMapped={false} />
          </mesh>
          <mesh
            position={[0, y + 0.25, 0]}
            onClick={click}
            onPointerOver={(e) => (e.stopPropagation(), setHovered(true))}
            onPointerOut={() => setHovered(false)}
          >
            <cylinderGeometry args={[0.42 * s, 0.42 * s, 0.5, 16]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        </>
      )}
    </group>
  )
}

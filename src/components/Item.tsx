import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { MathUtils, type Group } from 'three'
import { inspect } from '../inspect'
import { heightOf, type Memory } from '../memories'
import type { SlotDef } from '../rooms'
import { useStore } from '../store'
import { ItemModel } from './ItemModel'
import { Label } from './Label'

/**
 * A memory resting on a spot. Hover shows its name; click opens it
 * (or, while carrying something, swaps the two).
 */
export function Item({ memory, slot }: { memory: Memory; slot: SlotDef }) {
  const ref = useRef<Group>(null)
  const [hovered, setHovered] = useState(false)
  const idle = useStore((s) => s.phase === 'idle')
  const open = useStore((s) => s.inspecting === memory.id || s.showcase === memory.id)
  useCursor(hovered && idle)

  const [x, y, z] = slot.pos
  const scale = slot.scale ?? 1
  const facing = Math.atan2(-x, -z) // turn to face the middle of the room

  useFrame((state, dt) => {
    const g = ref.current
    if (!g) return
    const on = hovered && idle
    g.position.y = MathUtils.damp(g.position.y, on ? 0.06 : 0, 10, dt)
    g.rotation.y = MathUtils.damp(g.rotation.y, on ? Math.sin(state.clock.elapsedTime * 2) * 0.18 : 0, 6, dt)
    g.scale.setScalar(MathUtils.damp(g.scale.x, on ? 1.08 : 1, 10, dt))
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return // that was a drag-to-look, not a click
    setHovered(false)
    const s = useStore.getState()
    if (s.held) s.grab(memory.id)
    else inspect(memory.id)
  }

  return (
    <group position={[x, y, z]} rotation={[0, facing, 0]} scale={scale}>
      <group
        ref={ref}
        onClick={click}
        onPointerOver={(e) => (e.stopPropagation(), setHovered(true))}
        onPointerOut={() => setHovered(false)}
      >
        <ItemModel memory={memory} open={open} />
      </group>
      {hovered && idle && (
        <Label text={memory.title} position={[0, heightOf(memory) + 0.22, 0]} height={0.2 / scale} />
      )}
    </group>
  )
}

import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { MathUtils, type Group } from 'three'
import type { ItemKind, Vec3 } from '../rooms'
import { useStore } from '../store'
import { ItemModel } from './ItemModel'

/** An item resting on a slot. Hover lifts it; click picks it up (or swaps with what you hold). */
export function Item({ id, kind, position }: { id: string; kind: ItemKind; position: Vec3 }) {
  const ref = useRef<Group>(null)
  const [hovered, setHovered] = useState(false)
  const idle = useStore((s) => s.phase === 'idle')
  useCursor(hovered && idle)

  useFrame((state, dt) => {
    const g = ref.current
    if (!g) return
    const on = hovered && idle
    g.position.y = MathUtils.damp(g.position.y, on ? 0.08 : 0, 10, dt)
    g.rotation.y = MathUtils.damp(g.rotation.y, on ? Math.sin(state.clock.elapsedTime * 2) * 0.25 : 0, 6, dt)
    const s = MathUtils.damp(g.scale.x, on ? 1.1 : 1, 10, dt)
    g.scale.setScalar(s)
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return // that was a drag-to-look, not a click
    useStore.getState().grab(id)
  }

  return (
    <group position={position}>
      <group
        ref={ref}
        onClick={click}
        onPointerOver={(e) => (e.stopPropagation(), setHovered(true))}
        onPointerOut={() => setHovered(false)}
      >
        <ItemModel kind={kind} />
      </group>
    </group>
  )
}

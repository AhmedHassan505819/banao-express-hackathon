import { ROOMS } from '../rooms'
import { useStore } from '../store'
import { Suspense } from 'react'
import { CameraRig } from './CameraRig'
import { Door } from './Door'
import { Item } from './Item'
import { Model } from './Model'
import { RoomShell } from './RoomShell'
import { Slot } from './Slot'

export function Experience() {
  const room = useStore((s) => s.room)
  const items = useStore((s) => s.items)
  const def = ROOMS[room]

  return (
    <>
      <color attach="background" args={[def.ceiling]} />
      <hemisphereLight args={['#ffffff', def.floor, 0.9]} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[2.5, 5, 3]} intensity={1.8} color="#fff4e0" />

      <Suspense fallback={null}>
      <CameraRig />
      <RoomShell def={def} />

      {def.decor.map((d, i) => (
        <Model key={`${room}-decor-${i}`} name={d.model} accent={def.accent} position={d.pos} rotation={[0, d.rot ?? 0, 0]} />
      ))}

      {def.doors.map((d) => (
        <Door key={`${room}-${d.to}`} door={d} color={def.accent} />
      ))}
      {def.slots.map((p, i) => (
        <Slot key={`${room}-${i}`} room={room} index={i} position={p} color={def.accent} />
      ))}
      {Object.entries(items)
        .filter(([, it]) => it.room === room)
        .map(([id, it]) => (
          <Item key={`${room}-${id}`} id={id} kind={it.kind} position={def.slots[it.slot]} />
        ))}
      </Suspense>
    </>
  )
}

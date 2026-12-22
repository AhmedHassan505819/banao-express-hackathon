import { announce, calm } from './a11y'
import { cam, shortest, yawToward } from './cam'
import { inspect } from './inspect'
import { TEMPLATES } from './house'
import type { RoomId } from './rooms'
import { getLayout, useStore } from './store'
import { teleport } from './travel'

/** The same things a click in the 3D room does, for buttons, keyboards and screen readers. */

export function openMemory(id: string) {
  const s = useStore.getState()
  const m = s.memories[id]
  if (!m?.room || s.phase !== 'idle') return
  if (s.held) return announce(`Your hands are full. Put ${s.memories[s.held].title} down first.`)
  s.setPlan('closed')
  if (m.room === s.room) inspect(id)
  else teleport(m.room, () => inspect(id))
}

/** Turn to look at a spot in the room, so what has keyboard focus is also what's on screen. */
export function lookAt(x: number, z: number) {
  if (useStore.getState().phase !== 'idle' || Math.hypot(x, z) < 0.3) return
  cam.targetYaw = shortest(cam.yaw, yawToward(x, z))
  cam.targetPitch = -0.12
  if (calm()) {
    cam.yaw = cam.targetYaw
    cam.pitch = cam.targetPitch
  }
}

export function freeSlots(room: RoomId): number[] {
  const { rooms, memories } = useStore.getState()
  if (!rooms[room]) return []
  const taken = new Set(Object.values(memories).filter((m) => m.room === room).map((m) => m.slot))
  return TEMPLATES[rooms[room].template].slots.map((_, i) => i).filter((i) => !taken.has(i))
}

/** Put the carried memory on the free spot nearest to where you're looking. */
export function putDown() {
  const s = useStore.getState()
  const layout = getLayout()
  if (!s.held || !layout) return
  const title = s.memories[s.held].title
  const turn = (i: number) => Math.abs(shortest(cam.yaw, yawToward(layout.slots[i].pos[0], layout.slots[i].pos[2])) - cam.yaw)
  const [slot] = freeSlots(s.room).sort((a, b) => turn(a) - turn(b))
  if (slot === undefined) return announce('This room is full. Try another room.')
  s.place(s.room, slot)
  if (useStore.getState().held) return
  lookAt(layout.slots[slot].pos[0], layout.slots[slot].pos[2])
  announce(`${title} is in the ${s.rooms[s.room].name} now.`)
}

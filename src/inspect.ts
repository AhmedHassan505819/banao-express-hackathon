import gsap from 'gsap'
import { MathUtils, Vector3 } from 'three'
import { cam, EYE, shortest } from './cam'
import { KIND_INFO } from './memories'
import { ROOMS } from './rooms'
import { useStore } from './store'

let saved = { yaw: 0, pitch: 0 }

/** Mini cutscene: lean in toward a memory so its lid can open and the side panel can show what's inside. */
export function inspect(id: string) {
  const s = useStore.getState()
  const m = s.memories[id]
  if (s.phase !== 'idle' || s.held || !m?.room) return
  const slot = ROOMS[m.room].slots[m.slot]
  const size = KIND_INFO[m.kind].height * (slot.scale ?? 1)

  const target = new Vector3(slot.pos[0], slot.pos[1] + size * 0.45, slot.pos[2])
  const toward = new Vector3(-target.x, 0, -target.z)
  if (toward.lengthSq() < 0.01) toward.set(0, 0, 1)
  toward.normalize()
  const eye = target.clone().addScaledVector(toward, 0.72 + size * 1.3)
  eye.y = MathUtils.clamp(target.y + 0.5 + size * 1.1, 0.75, 2.8) // high enough to look inside open lids
  eye.x = MathUtils.clamp(eye.x, -3.5, 3.5)
  eye.z = MathUtils.clamp(eye.z, -3.5, 3.5)

  const d = target.clone().sub(eye)
  let yaw = Math.atan2(-d.x, -d.z)
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
  if (window.innerWidth > 900) yaw -= 0.3 // keep the memory clear of the side panel

  saved = { yaw: cam.yaw, pitch: cam.pitch }
  s.setPhase('inspecting')
  s.setInspecting(id)
  gsap.to(cam.pos, { x: eye.x, y: eye.y, z: eye.z, duration: 1.1, ease: 'power3.inOut' })
  gsap.to(cam, { yaw: shortest(cam.yaw, yaw), pitch, duration: 1.1, ease: 'power3.inOut' })
}

/** Step back to the middle of the room. `after` runs once the camera has settled. */
export function closeInspect(after?: () => void) {
  const s = useStore.getState()
  if (s.phase !== 'inspecting') return
  s.setInspecting(null)
  gsap.to(cam.pos, { x: 0, y: EYE, z: 0, duration: 0.9, ease: 'power3.inOut' })
  gsap.to(cam, {
    yaw: shortest(cam.yaw, saved.yaw),
    pitch: saved.pitch,
    duration: 0.9,
    ease: 'power3.inOut',
    onComplete: () => {
      cam.targetYaw = cam.yaw
      cam.targetPitch = cam.pitch
      useStore.getState().setPhase('idle')
      after?.()
    },
  })
}

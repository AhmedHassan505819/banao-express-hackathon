import gsap from 'gsap'
import { MathUtils, Vector3 } from 'three'
import { calm } from './a11y'
import { cam, EYE, shortest } from './cam'
import { heightOf } from './memories'
import { getLayout, useStore } from './store'

let saved = { yaw: 0, pitch: 0 }

/** How long a camera move takes: with less motion it's a cut. */
const secs = (n: number) => (calm() ? 0.01 : n)

/** Mini cutscene: lean in toward a memory so its lid can open and the side panel can show what's inside. */
export function inspect(id: string) {
  const s = useStore.getState()
  const m = s.memories[id]
  if (s.phase !== 'idle' || s.held || !m?.room) return
  const slot = getLayout(m.room)?.slots[m.slot]
  if (!slot) return
  const size = heightOf(m) * (slot.scale ?? 1)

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
  gsap.to(cam.pos, { x: eye.x, y: eye.y, z: eye.z, duration: secs(1.1), ease: 'power3.inOut' })
  gsap.to(cam, { yaw: shortest(cam.yaw, yaw), pitch, duration: secs(1.1), ease: 'power3.inOut' })
}

/** Step back to the middle of the room. `after` runs once the camera has settled. */
export function closeInspect(after?: () => void) {
  const s = useStore.getState()
  if (s.phase !== 'inspecting') return
  s.setInspecting(null)
  gsap.to(cam.pos, { x: 0, y: EYE, z: 0, duration: secs(0.9), ease: 'power3.inOut' })
  gsap.to(cam, {
    yaw: shortest(cam.yaw, saved.yaw),
    pitch: saved.pitch,
    duration: secs(0.9),
    ease: 'power3.inOut',
    onComplete: () => {
      cam.targetYaw = cam.yaw
      cam.targetPitch = cam.pitch
      useStore.getState().setPhase('idle')
      after?.()
    },
  })
}

let leaning = false

/**
 * Step up to a piece of furniture to look into an open drawer or cupboard. The room stays
 * usable (you can still drag to look around); `leanBack` returns to the middle.
 */
export function leanTo(target: Vector3, front: Vector3, dist: number, above: number) {
  const eye = target.clone().addScaledVector(front, dist)
  eye.y = MathUtils.clamp(target.y + above, 1.0, 2.1)
  eye.x = MathUtils.clamp(eye.x, -3.3, 3.3)
  eye.z = MathUtils.clamp(eye.z, -3.3, 3.3)
  const d = target.clone().sub(eye)
  gsap.killTweensOf(cam.pos)
  gsap.killTweensOf(cam, 'targetYaw,targetPitch')
  gsap.to(cam.pos, { x: eye.x, y: eye.y, z: eye.z, duration: secs(0.9), ease: 'power3.inOut' })
  gsap.to(cam, {
    targetYaw: shortest(cam.yaw, Math.atan2(-d.x, -d.z)),
    targetPitch: Math.atan2(d.y, Math.hypot(d.x, d.z)),
    duration: secs(0.9),
    ease: 'power3.inOut',
  })
  leaning = true
}

export function leanBack() {
  if (!leaning) return
  leaning = false
  gsap.killTweensOf(cam.pos)
  gsap.to(cam.pos, { x: 0, y: EYE, z: 0, duration: secs(0.9), ease: 'power3.inOut' })
  gsap.to(cam, { targetPitch: -0.06, duration: secs(0.9), ease: 'power3.inOut' })
}
// a trip to another room puts the camera back in the middle by itself
useStore.subscribe((s, prev) => {
  if (s.room !== prev.room) leaning = false
})

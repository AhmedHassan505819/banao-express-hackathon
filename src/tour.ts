import gsap from 'gsap'
import { MathUtils, Vector3 } from 'three'
import { calm } from './a11y'
import { cam, EYE, shortest } from './cam'
import { petAt } from './petWorld'
import { usePet } from './pet'
import { heightOf, type MemoryKind } from './memories'
import { onWall } from './rooms'
import { getLayout, useStore } from './store'

/**
 * The landing page tour: as you scroll, the camera glides to real things in the room behind the
 * page. Gentler than opening a memory: the camera only leans in partway and the lid opens.
 */

/** Stand in the middle of the room, facing its window. */
export function faceWindow() {
  const win = getLayout()?.window
  const [wx, , wz] = win ? onWall(win, 0) : [0, 0, -1]
  cam.pos.set(0, EYE, 0)
  cam.yaw = cam.targetYaw = Math.atan2(-wx, -wz)
  cam.pitch = cam.targetPitch = -0.05
}

function glide(eye: Vector3, target: Vector3, offsetYaw = 0) {
  const d = target.clone().sub(eye)
  const yaw = Math.atan2(-d.x, -d.z) + offsetYaw
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
  gsap.killTweensOf(cam.pos)
  gsap.to(cam.pos, { x: eye.x, y: eye.y, z: eye.z, duration: calm() ? 0.01 : 1.6, ease: 'power3.inOut' })
  cam.targetYaw = shortest(cam.yaw, yaw)
  cam.targetPitch = pitch
}

/** Lean toward the first memory of this kind in the room (preferring one with things in it). */
export function showKind(kind: MemoryKind, side: 1 | -1): boolean {
  const s = useStore.getState()
  const layout = getLayout()
  const here = Object.values(s.memories)
    .filter((m) => m.room === s.room && m.kind === kind && layout?.slots[m.slot])
    .sort((a, b) => b.things.length - a.things.length)
  const m = here[0]
  if (!m || !layout) {
    s.setShowcase(null)
    return false
  }
  const slot = layout.slots[m.slot]
  const size = heightOf(m) * (slot.scale ?? 1)
  const target = new Vector3(slot.pos[0], slot.pos[1] + size * 0.4, slot.pos[2])
  const toward = new Vector3(-target.x, 0, -target.z)
  if (toward.lengthSq() < 0.01) toward.set(0, 0, 1)
  toward.normalize()
  const eye = target.clone().addScaledVector(toward, 1.25 + size * 1.6)
  eye.y = MathUtils.clamp(target.y + 0.7 + size, 1.0, 2.6)
  eye.x = MathUtils.clamp(eye.x, -3.2, 3.2)
  eye.z = MathUtils.clamp(eye.z, -3.2, 3.2)
  // the caption sits on one side of the screen, so keep the object on the other
  glide(eye, target, innerWidth > 900 ? -side * 0.36 : 0)
  s.setShowcase(m.id)
  return true
}

/** Keep the pet in view while it comes running. Returns a function that stops following. */
export function followPet(side: 1 | -1): () => void {
  useStore.getState().setShowcase(null)
  gsap.killTweensOf(cam.pos)
  gsap.to(cam.pos, { x: 0, y: EYE, z: 0, duration: calm() ? 0.01 : 1.4, ease: 'power3.inOut' })
  const lean = innerWidth > 900 ? -side * 0.32 : 0
  let raf = 0
  const tick = () => {
    const d = petAt[usePet.getState().chosen].clone().setY(0.3).sub(cam.pos)
    if (d.lengthSq() > 0.04) {
      cam.targetYaw = shortest(cam.yaw, Math.atan2(-d.x, -d.z) + lean)
      cam.targetPitch = Math.max(-0.75, Math.atan2(d.y, Math.hypot(d.x, d.z)))
    }
    raf = requestAnimationFrame(tick)
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)
}

/** Back to the middle, facing the window. */
export function endTour() {
  useStore.getState().setShowcase(null)
  const win = getLayout()?.window
  const [wx, , wz] = win ? onWall(win, 0) : [0, 0, -1]
  gsap.killTweensOf(cam.pos)
  gsap.to(cam.pos, { x: 0, y: EYE, z: 0, duration: calm() ? 0.01 : 1.4, ease: 'power3.inOut' })
  cam.targetYaw = shortest(cam.yaw, Math.atan2(-wx, -wz))
  cam.targetPitch = -0.05
}

import gsap from 'gsap'
import { cam, EYE, shortest, yawToward } from './cam'
import { ROOMS, WALLS, type DoorDef } from './rooms'
import { useStore } from './store'

const INSIDE = 0.8 // how far toward the door (as a fraction of the half-room) the camera walks

/** Door-to-door cutscene: turn to the door, it swings open, fly through, fade, arrive in the next room. */
export function travel(door: DoorDef) {
  const s = useStore.getState()
  if (s.phase !== 'idle') return
  const from = s.room
  s.setPhase('traveling')
  s.setOpeningDoor(door.to)

  const [px, , pz] = WALLS[door.wall].pos
  const tl = gsap.timeline()

  tl.to('.bar', { scaleY: 1, duration: 0.5, ease: 'power2.out' }, 0)
  tl.to(cam, { yaw: shortest(cam.yaw, yawToward(px, pz)), pitch: 0, duration: 0.7, ease: 'power2.inOut' }, 0)
  tl.to(cam.pos, { x: px * INSIDE, z: pz * INSIDE, duration: 1.1, ease: 'power2.in' }, 0.55)
  tl.to('#fade', { opacity: 1, duration: 0.35, ease: 'power1.in' }, '-=0.35')

  tl.call(() => {
    const st = useStore.getState()
    st.setOpeningDoor(null)
    st.setRoom(door.to)
    const back = ROOMS[door.to].doors.find((d) => d.to === from)
    const [bx, , bz] = back ? WALLS[back.wall].pos : [0, 0, 4]
    cam.pos.set(bx * INSIDE, EYE, bz * INSIDE)
    cam.yaw = Math.atan2(bx, bz) // facing away from the door we came through
    cam.pitch = 0

    gsap.timeline()
      .to('#fade', { opacity: 0, duration: 0.5 }, 0)
      .fromTo('#roomTitle', { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6 }, 0.3)
      .to('.bar', { scaleY: 0, duration: 0.5, ease: 'power2.in' }, 1.0)
      .to('#roomTitle', { opacity: 0, duration: 0.7 }, 2.0)
  })

  tl.to(cam.pos, { x: 0, z: 0, duration: 1.2, ease: 'power2.out' })
  tl.call(() => {
    cam.targetYaw = cam.yaw
    cam.targetPitch = cam.pitch
    useStore.getState().setPhase('idle')
  })
}

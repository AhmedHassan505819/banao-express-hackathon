import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MathUtils, Vector3, type Group, type PerspectiveCamera } from 'three'
import { cam } from '../cam'
import { closeInspect } from '../inspect'
import { heightOf } from '../memories'
import { useStore } from '../store'
import { ItemModel } from './ItemModel'

const PITCH_MIN = -0.6
const PITCH_MAX = 0.55

/** Fixed-position camera: drag (mouse or touch), two-finger swipe on a trackpad, a mouse wheel or arrow keys to look around. Also carries the held item. */
export function CameraRig() {
  const { camera, gl } = useThree()
  const heldRef = useRef<Group>(null)
  const heldMemory = useStore((s) => (s.held ? s.memories[s.held] : null))
  const offset = useMemo(() => new Vector3(), [])

  useEffect(() => {
    const el = gl.domElement
    el.style.touchAction = 'none'
    let dragging = false
    let lx = 0
    let ly = 0
    const down = (e: PointerEvent) => {
      dragging = true
      lx = e.clientX
      ly = e.clientY
    }
    const move = (e: PointerEvent) => {
      if (!dragging || useStore.getState().phase !== 'idle') return
      cam.targetYaw += (e.clientX - lx) * 0.0045
      cam.targetPitch = MathUtils.clamp(cam.targetPitch + (e.clientY - ly) * 0.0035, PITCH_MIN, PITCH_MAX)
      lx = e.clientX
      ly = e.clientY
    }
    const up = () => (dragging = false)
    // A two-finger swipe on a trackpad turns the room the way a drag would: the view follows the
    // fingers. A plain mouse wheel (big whole steps, no sideways part) turns left and right instead.
    // Pinch (ctrlKey) is swallowed so it doesn't zoom the whole page.
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      if (e.ctrlKey || useStore.getState().phase !== 'idle') return
      const px = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
      const dx = e.deltaX * px
      const dy = e.deltaY * px
      const mouseWheel = e.deltaMode !== 0 || (dx === 0 && Math.abs(dy) >= 50 && Number.isInteger(dy))
      if (mouseWheel) {
        cam.targetYaw += Math.sign(dy) * 0.18
        return
      }
      cam.targetYaw -= dx * 0.0042
      cam.targetPitch = MathUtils.clamp(cam.targetPitch - dy * 0.003, PITCH_MIN, PITCH_MAX)
    }
    const key = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest?.('input, textarea, select, [contenteditable]')) return
      if (e.key === 'Escape' && useStore.getState().phase === 'inspecting') return closeInspect()
      if (useStore.getState().phase !== 'idle') return
      if (e.key === 'ArrowLeft') cam.targetYaw += 0.25
      if (e.key === 'ArrowRight') cam.targetYaw -= 0.25
      if (e.key === 'ArrowUp') cam.targetPitch = Math.min(PITCH_MAX, cam.targetPitch + 0.15)
      if (e.key === 'ArrowDown') cam.targetPitch = Math.max(PITCH_MIN, cam.targetPitch - 0.15)
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('wheel', wheel)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
    }
  }, [gl])

  useFrame((state, dt) => {
    if (import.meta.env.DEV) Object.assign(window, { __gl: state.gl, __scene: state.scene }) // renderer stats and scene, for checking
    if (useStore.getState().phase === 'idle') {
      cam.yaw = MathUtils.damp(cam.yaw, cam.targetYaw, 9, dt)
      cam.pitch = MathUtils.damp(cam.pitch, cam.targetPitch, 9, dt)
    }
    camera.position.copy(cam.pos)
    // on a tall screen the taller view would be mostly ceiling: look a little lower
    const tilt = -Math.max(0, (camera as PerspectiveCamera).fov - 62) * (Math.PI / 180) * 0.4
    camera.rotation.set(cam.pitch + tilt, cam.yaw, 0, 'YXZ')

    const g = heldRef.current
    if (g) {
      const bob = Math.sin(state.clock.elapsedTime * 2) * 0.012
      offset.set(0.42, -0.36 + bob, -1).applyQuaternion(camera.quaternion)
      g.position.copy(camera.position).add(offset)
      g.quaternion.copy(camera.quaternion)
      g.rotateX(0.35)
      g.rotateY(-0.6)
    }
  })

  return (
    <group ref={heldRef} scale={heldMemory ? Math.min(0.6, 0.26 / Math.max(heightOf(heldMemory), 0.3)) : 0.5}>
      {heldMemory && <ItemModel memory={heldMemory} />}
    </group>
  )
}

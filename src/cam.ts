import { Vector3 } from 'three'

export const EYE = 1.55

/**
 * Single source of truth for the camera. Drag input writes the targets,
 * cutscenes tween yaw/pitch/pos directly; CameraRig copies it onto the camera each frame.
 */
export const cam = {
  yaw: 0,
  pitch: 0,
  targetYaw: 0,
  targetPitch: 0,
  pos: new Vector3(0, EYE, 0),
}

/** Angle equal to `to` but within half a turn of `from`, so tweens take the short way round. */
export function shortest(from: number, to: number) {
  const TAU = Math.PI * 2
  let d = (to - from) % TAU
  if (d > Math.PI) d -= TAU
  if (d < -Math.PI) d += TAU
  return from + d
}

/** Yaw that looks from the room centre toward point (x, z). */
export const yawToward = (x: number, z: number) => Math.atan2(-x, -z)

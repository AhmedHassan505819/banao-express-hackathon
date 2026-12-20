import { Box3, Quaternion, Vector3, type Object3D } from 'three'
import { cam } from './cam'
import type { PetKind } from './pet'
import { ROOM_HALF } from './rooms'
import { sfx } from './sound/sfx'
import { getLayout, useStore } from './store'

/**
 * What the pets share: the floor plan they walk around (furniture measured from the scene itself),
 * where each of them is, and the ball, with its own little bit of physics.
 */

// ------------------------------------------------------------------ the floor

/** Furniture footprints on the floor (world axis-aligned boxes), plus how tall each is. */
export type Solid = { x0: number; x1: number; z0: number; z1: number; top: number }
export let solids: Solid[] = []
/** Pets keep this far from the walls. */
export const BOUND = ROOM_HALF - 0.55

/** Furniture you can walk across or that hangs above the floor. */
const SOFT = /^(rug|slippers|string_lights|pendant|hanging|wall_|floor_cushions|mochi_bed|corkboard|mirror|curtain|window)/
export const isSolid = (model: string, y: number) => y < 0.3 && !SOFT.test(model)

const box = new Box3()
/** Measure everything tagged `userData.solid` in the scene, and the memories standing in the room. */
export function measureFloor(scene: Object3D, room: string) {
  const out: Solid[] = []
  scene.traverse((o) => {
    if (!o.userData.solid) return
    box.setFromObject(o)
    if (box.isEmpty()) return
    out.push({ x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, top: box.max.y })
  })
  const layout = getLayout(room)
  if (layout) {
    const taken = new Set(Object.values(useStore.getState().memories).filter((m) => m.room === room).map((m) => m.slot))
    layout.slots.forEach((s, i) => {
      if (!s.table && !taken.has(i)) return
      if (s.pos[1] > 1) return // on a shelf
      const r = s.table ? 0.28 : 0.22
      out.push({ x0: s.pos[0] - r, x1: s.pos[0] + r, z0: s.pos[2] - r, z1: s.pos[2] + r, top: s.pos[1] + 0.3 })
    })
  }
  solids = out
}

/** Distance from (x, z) to a footprint (0 inside), and the nearest point on it. */
function nearest(s: Solid, x: number, z: number) {
  const cx = Math.min(Math.max(x, s.x0), s.x1)
  const cz = Math.min(Math.max(z, s.z0), s.z1)
  return { cx, cz, d: Math.hypot(x - cx, z - cz) }
}

export function walkable(x: number, z: number, margin = 0.24) {
  if (Math.abs(x) > BOUND || Math.abs(z) > BOUND) return false
  return solids.every((s) => nearest(s, x, z).d > margin)
}

/** The nearest open floor to (x, z). */
export function openFloor(x: number, z: number, margin = 0.26): Vector3 {
  x = Math.min(Math.max(x, -BOUND), BOUND)
  z = Math.min(Math.max(z, -BOUND), BOUND)
  if (walkable(x, z, margin)) return new Vector3(x, 0, z)
  for (let r = 0.15; r < 3; r += 0.15) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      // try toward the middle of the room first
      const ang = Math.atan2(-z, -x) + a
      const nx = x + Math.cos(ang) * r
      const nz = z + Math.sin(ang) * r
      if (walkable(nx, nz, margin)) return new Vector3(nx, 0, nz)
    }
  }
  return new Vector3(0, 0, 0)
}

/** Which way to step from `pos` toward `to`, bending around furniture and the other pet. */
export function steer(pos: Vector3, to: Vector3, self: PetKind, out: Vector3) {
  out.set(to.x - pos.x, 0, to.z - pos.z)
  const dist = out.length()
  if (dist < 1e-4) return out.set(0, 0, 0)
  out.divideScalar(dist)
  const RANGE = 0.5
  for (const s of solids) {
    const { cx, cz, d } = nearest(s, pos.x, pos.z)
    if (d > RANGE) continue
    let nx = pos.x - cx
    let nz = pos.z - cz
    if (d < 1e-4) {
      // inside: out along the shortest way
      const dx0 = pos.x - s.x0, dx1 = s.x1 - pos.x, dz0 = pos.z - s.z0, dz1 = s.z1 - pos.z
      const m = Math.min(dx0, dx1, dz0, dz1)
      nx = m === dx0 ? -1 : m === dx1 ? 1 : 0
      nz = m === dz0 ? -1 : m === dz1 ? 1 : 0
    } else {
      nx /= d
      nz /= d
    }
    // only push when heading into it, and slide along its side rather than bounce off
    const into = -(out.x * nx + out.z * nz)
    if (into <= 0 && d > 0.2) continue
    const k = ((RANGE - d) / RANGE) * 1.6
    out.x += nx * k
    out.z += nz * k
  }
  for (const [kind, p] of Object.entries(petAt) as [PetKind, Vector3][]) {
    if (kind === self) continue
    const dx = pos.x - p.x
    const dz = pos.z - p.z
    const d = Math.hypot(dx, dz)
    if (d < 0.55 && d > 1e-4) {
      out.x += (dx / d) * (0.55 - d) * 2
      out.z += (dz / d) * (0.55 - d) * 2
    }
  }
  return out.normalize()
}

/** Where each pet stands right now. */
export const petAt: Record<PetKind, Vector3> = { mochi: new Vector3(99, 0, 99), dango: new Vector3(99, 0, 99) }

// ------------------------------------------------------------------ you

const fwd = new Vector3()
const right = new Vector3()
/** Where your hand would be: low and to the right of what you're looking at. */
export function handAt(out: Vector3, bob = 0) {
  fwd.set(-Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), -Math.cos(cam.yaw) * Math.cos(cam.pitch))
  right.set(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw))
  return out.copy(cam.pos).addScaledVector(fwd, 0.55).addScaledVector(right, 0.2).add(new Vector3(0, -0.24 + bob, 0))
}

/** Somewhere on the floor in front of you, where a pet can come and sit. */
export function nearYou(d = 1.3) {
  return openFloor(cam.pos.x - Math.sin(cam.yaw) * d, cam.pos.z - Math.cos(cam.yaw) * d)
}

// ------------------------------------------------------------------ the ball

export const BALL_R = 0.065
const G = 9.8

export const toy = {
  pos: new Vector3(0.9, BALL_R, 1.1),
  vel: new Vector3(),
  spin: new Vector3(), // angular velocity
  rot: new Quaternion(),
  mode: 'rest' as 'rest' | 'held' | 'flying' | 'carried',
  /** Which pet has it in its mouth. */
  by: null as PetKind | null,
  /** Bumped on every throw, so the pets notice. */
  throws: 0,
  /** Who threw it last: you, or a pet dropping it at your feet. */
  from: 'you' as 'you' | PetKind,
}

/** A fresh room: the ball lies somewhere on the open floor. */
export function placeBall() {
  for (let i = 0; i < 40; i++) {
    const x = (Math.random() * 2 - 1) * 2.4
    const z = (Math.random() * 2 - 1) * 2.4
    if (Math.hypot(x, z) > 1 && walkable(x, z, 0.2)) {
      toy.pos.set(x, BALL_R, z)
      break
    }
  }
  toy.vel.set(0, 0, 0)
  toy.mode = 'rest'
  toy.by = null
}

export function pickUpBall() {
  toy.mode = 'held'
  toy.by = null
  sfx.pickUp()
}

/** Throw from your hand so the ball lands at `target` (it then bounces and rolls on). */
export function throwBall(target: Vector3) {
  const from = handAt(new Vector3())
  const t = openFloor(target.x, target.z, 0.12)
  const d = Math.hypot(t.x - from.x, t.z - from.z)
  const time = Math.min(1.05, Math.max(0.5, 0.42 + d * 0.13))
  toy.pos.copy(from)
  toy.vel.set((t.x - from.x) / time, (BALL_R - from.y + 0.5 * G * time * time) / time, (t.z - from.z) / time)
  toy.spin.set(toy.vel.z, 0, -toy.vel.x).multiplyScalar(0.4 / BALL_R) // a little topspin
  toy.mode = 'flying'
  toy.from = 'you'
  toy.throws++
  sfx.whoosh()
}

/** Toss it gently from (pos) with velocity (vel): a pet dropping it, or you letting go. */
export function dropBall(pos: Vector3, vel: Vector3, from: 'you' | PetKind) {
  toy.pos.copy(pos)
  toy.vel.copy(vel)
  toy.mode = 'flying'
  toy.by = null
  toy.from = from
}

const q = new Quaternion()
const axis = new Vector3()
const WALL = ROOM_HALF - BALL_R - 0.08

/** Gravity, bounces off the floor, walls and furniture, rolling friction. */
export function stepBall(dt: number) {
  if (toy.mode !== 'flying') return
  const p = toy.pos
  const v = toy.vel
  v.y -= G * dt
  p.addScaledVector(v, dt)

  // floor
  if (p.y < BALL_R) {
    p.y = BALL_R
    if (v.y < 0) {
      const hit = -v.y
      if (hit > 0.7) sfx.bounce(hit / 5)
      v.y = hit > 0.45 ? hit * 0.52 : 0
      v.x *= 0.84
      v.z *= 0.84
    }
  }
  const grounded = p.y <= BALL_R + 1e-3 && Math.abs(v.y) < 1e-3
  // walls
  for (const k of ['x', 'z'] as const) {
    if (Math.abs(p[k]) > WALL) {
      p[k] = Math.sign(p[k]) * WALL
      if (Math.abs(v[k]) > 0.8) sfx.bounce(Math.abs(v[k]) / 6)
      v[k] = -v[k] * 0.6
    }
  }
  // furniture sides (the ball sails over anything lower than it)
  for (const s of solids) {
    if (p.y - BALL_R > s.top) continue
    if (p.x < s.x0 - BALL_R || p.x > s.x1 + BALL_R || p.z < s.z0 - BALL_R || p.z > s.z1 + BALL_R) continue
    const pen = [p.x - (s.x0 - BALL_R), s.x1 + BALL_R - p.x, p.z - (s.z0 - BALL_R), s.z1 + BALL_R - p.z]
    const m = Math.min(...pen)
    const i = pen.indexOf(m)
    const k = i < 2 ? 'x' : 'z'
    const sign = i % 2 === 0 ? -1 : 1
    p[k] += sign * m
    if (v[k] * sign < 0) {
      if (Math.abs(v[k]) > 0.8) sfx.bounce(Math.abs(v[k]) / 6)
      v[k] = -v[k] * 0.55
    }
  }

  if (grounded) {
    // rolling: friction, and spin to match the ground speed
    const f = Math.exp(-1.7 * dt)
    v.x *= f
    v.z *= f
    toy.spin.set(v.z, 0, -v.x).divideScalar(BALL_R)
    if (Math.hypot(v.x, v.z) < 0.035) {
      v.set(0, 0, 0)
      toy.mode = 'rest'
    }
  }
  const w = toy.spin.length()
  if (w > 1e-3) {
    axis.copy(toy.spin).divideScalar(w)
    q.setFromAxisAngle(axis, w * dt)
    toy.rot.premultiply(q)
  }
}

import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { MathUtils, type Group, type Object3D } from 'three'
import { ambient, shooMagpie } from '../ambient'
import { useModel } from './Model'

/**
 * A little robin that visits the windowsill now and then. It swoops in along the wall, flaring its
 * wings to land, then hops about, pecks at the sill, looks round the room and flicks its tail, and
 * flies off again after a while (or straight away if you click it).
 *
 * Window-local space: x along the sill, y up (sill top at `sillY`), +z into the room.
 */

// how each pivot moves; the signs come from the model (see blender/build_props.py, songbird)
export const BIRD = {
  wingUp: -1, // sign of rotation.z on wing_l_pivot that raises the left wing (right wing is mirrored)
  tailUp: 1, // sign of rotation.x on tail_pivot that lifts the tail
  peck: 1, // sign of rotation.x on body_pivot that tips the bird forward
  scale: 1.75,
}

const FLY_IN = 1.5
const FLY_OUT = 1.3

const ease = (k: number) => k * k * (3 - 2 * k)
const bez = (a: number, b: number, c: number, k: number) => (1 - k) * (1 - k) * a + 2 * (1 - k) * k * b + k * k * c

/** One flap: quick downstroke, slower upstroke. Returns -1 (down) .. 1 (up). */
function flap(t: number, rate: number) {
  const p = (t * rate) % 1
  return p < 0.4 ? 1 - (p / 0.4) * 2 : -1 + ((p - 0.4) / 0.6) * 2
}

interface Plan {
  // a little script of what to do while sitting: each step lasts `d` seconds
  steps: { kind: 'look' | 'hop' | 'peck' | 'preen' | 'still'; d: number; to?: number; dir?: number }[]
}

function makePlan(span: number, startX: number): Plan {
  const steps: Plan['steps'] = []
  let x = startX
  for (let i = 0; i < 14; i++) {
    const r = Math.random()
    if (r < 0.28) {
      const to = MathUtils.clamp(x + (Math.random() < 0.5 ? -1 : 1) * (0.07 + Math.random() * 0.12), -span, span)
      steps.push({ kind: 'hop', d: 0.32, to })
      x = to
    } else if (r < 0.52) steps.push({ kind: 'look', d: 0.9 + Math.random() * 0.9, dir: (Math.random() - 0.5) * 2.4 })
    else if (r < 0.72) steps.push({ kind: 'peck', d: 0.75 })
    else if (r < 0.82) steps.push({ kind: 'preen', d: 0.9 })
    else steps.push({ kind: 'still', d: 0.5 + Math.random() * 0.8 })
  }
  return { steps }
}

export function Songbird({ sillY, span }: { sillY: number; span: number }) {
  const object = useModel('songbird')
  const parts = useMemo(() => {
    const get = (n: string) => object.getObjectByName(n) as Object3D | undefined
    return { body: get('body_pivot'), head: get('head_pivot'), wl: get('wing_l_pivot'), wr: get('wing_r_pivot'), tail: get('tail_pivot') }
  }, [object])
  const group = useRef<Group>(null)
  const [hover, setHover] = useState(false)
  const visit = useRef<{ since: number; plan: Plan; from: number } | null>(null)
  const state = useRef({ x: 0, face: 0, wing: 0, tail: 0 })

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const m = ambient.magpie
    if (!m) {
      g.visible = false
      visit.current = null
      return
    }
    if (!visit.current || visit.current.since !== m.since) {
      const from = Math.random() < 0.5 ? -1 : 1
      visit.current = { since: m.since, plan: makePlan(span, m.x * span), from }
      state.current.x = m.x * span
    }
    const v = visit.current
    const s = state.current
    const t = ambient.time
    const age = t - m.since
    g.visible = true

    let px = s.x
    let py = sillY
    let pz = 0.1
    let face = 0 // 0 = looking into the room, ±π/2 = side-on
    let pitch = 0
    let wings = 0 // folded
    let tail = 0
    let head = 0
    let headTilt = 0
    let bodyY = 0

    if (age < FLY_IN) {
      // swoop: from high up along the wall, down to the sill, flaring to land
      const k = ease(Math.min(1, age / FLY_IN))
      const sx = s.x + v.from * 1.7
      px = bez(sx, s.x + v.from * 0.5, s.x, k)
      py = bez(sillY + 0.75, sillY + 0.05, sillY, k)
      pz = bez(0.7, 0.45, 0.1, k)
      face = (-v.from * Math.PI) / 2 * (1 - ease(Math.max(0, (k - 0.75) / 0.25)))
      pitch = -0.25 * (1 - k)
      const flare = k > 0.8 ? (k - 0.8) / 0.2 : 0
      wings = k < 0.97 ? MathUtils.lerp(0.8 + flap(age, 7) * 0.8, 1.3, flare) : 0
      tail = flare * 0.5
    } else if (m.leaving !== null) {
      const k = Math.min(1, (t - m.leaving) / FLY_OUT)
      const dir = s.x > 0 ? 1 : -1
      const crouch = k < 0.12 ? k / 0.12 : 0
      const kk = Math.max(0, (k - 0.12) / 0.88)
      px = s.x + dir * kk * kk * 1.8
      py = sillY + (kk > 0 ? Math.pow(kk, 0.8) * 0.9 : 0) - crouch * 0.01
      pz = 0.1 + kk * 0.5
      face = (dir * Math.PI) / 2 * Math.min(1, kk * 4)
      pitch = -0.3 * Math.min(1, kk * 3)
      wings = kk > 0 ? 0.8 + flap(t, 8) * 0.8 : 0.2
      tail = -0.2 * kk
      g.scale.setScalar(BIRD.scale * (1 - kk * 0.25))
    } else {
      // sitting: work through the plan
      let local = age - FLY_IN
      const steps = v.plan.steps
      const total = steps.reduce((a, b) => a + b.d, 0)
      local %= total
      let i = 0
      while (local > steps[i].d) local -= steps[i++].d
      const step = steps[i]
      const k = local / step.d
      // x is wherever the last hop left it (the plan loops, so the first lap starts at the landing spot)
      const lastX = steps.slice(0, i).reverse().find((st) => st.kind === 'hop')?.to ?? s.x
      px = lastX
      switch (step.kind) {
        case 'hop': {
          const to = step.to!
          px = MathUtils.lerp(lastX, to, ease(k))
          py = sillY + Math.sin(k * Math.PI) * 0.045
          face = Math.sign(to - lastX) * 0.9 * Math.sin(Math.min(1, k * 1.3) * Math.PI)
          wings = Math.sin(k * Math.PI) * 0.35
          tail = Math.sin(k * Math.PI) * 0.4
          break
        }
        case 'look':
          head = step.dir! * Math.sin(Math.min(1, k * 3) * Math.PI * 0.5) * (k > 0.85 ? (1 - k) / 0.15 : 1)
          headTilt = Math.sin(k * Math.PI) * 0.25 * Math.sign(step.dir!)
          head = MathUtils.clamp(head, -0.9, 0.9)
          tail = Math.max(0, Math.sin(k * 14)) * 0.15
          break
        case 'peck': {
          // two quick pecks at the sill
          const p = Math.max(0, Math.sin(k * Math.PI * 4)) * (k < 0.9 ? 1 : 0)
          pitch = p * 0.4
          tail = p * 0.35
          bodyY = -p * 0.004
          break
        }
        case 'preen':
          head = Math.sin(k * Math.PI) * 0.9
          headTilt = Math.sin(k * Math.PI * 6) * 0.15
          wings = Math.sin(k * Math.PI) * 0.18
          break
        default:
          tail = Math.max(0, Math.sin(age * 9)) * 0.08
      }
      // breathing
      bodyY += Math.sin(age * 5) * 0.0012
      g.scale.setScalar(BIRD.scale * (hover ? 1.08 : 1))
    }

    // ease the angles a touch so no step snaps
    const ef = Math.min(1, dt * 14)
    s.face += (face - s.face) * ef
    s.wing += (wings - s.wing) * Math.min(1, dt * 30)
    s.tail += (tail - s.tail) * ef

    g.position.set(px, py, pz)
    g.rotation.y = s.face
    if (parts.body) {
      parts.body.rotation.x = BIRD.peck * pitch
      parts.body.position.y = (parts.body.userData.y0 ??= parts.body.position.y) + bodyY
    }
    if (parts.head) {
      parts.head.rotation.y = head
      parts.head.rotation.z = headTilt
    }
    if (parts.wl) parts.wl.rotation.z = BIRD.wingUp * s.wing
    if (parts.wr) parts.wr.rotation.z = -BIRD.wingUp * s.wing
    if (parts.tail) parts.tail.rotation.x = BIRD.tailUp * s.tail
  })

  return (
    <group ref={group} visible={false} scale={BIRD.scale}>
      <primitive
        object={object}
        onClick={(e: { stopPropagation: () => void }) => {
          e.stopPropagation()
          shooMagpie()
        }}
        onPointerOver={() => {
          setHover(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHover(false)
          document.body.style.cursor = ''
        }}
      />
    </group>
  )
}

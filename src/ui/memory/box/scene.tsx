import { RoundedBox } from '@react-three/drei'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { BallCollider, CuboidCollider, Physics, RigidBody, useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { CanvasTexture, DoubleSide, Euler, MathUtils, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Plane, PlaneGeometry, Quaternion, Raycaster, RepeatWrapping, Vector2, Vector3, type Camera, type Group } from 'three'
import type { Memory, Pose, Thing } from '../../../memories'
import { useStore } from '../../../store'
import { sfx } from '../../../sound/sfx'
import { Item, type ItemHandle, type Spawn } from './items'
import { cardTexture, darken, liningTexture, mix, tableTextures } from './textures'

/** Inside of the box, metres. Floor top is y = 0, the box is centred on the origin. */
export const IN_W = 0.46
export const IN_D = 0.3
const WALL = 0.016
const H = 0.12
const OUT_W = IN_W + WALL * 2
const OUT_D = IN_D + WALL * 2

const DYNAMIC = 0
const KINEMATIC = 2
const HAND_PARK = { x: 0, y: 3, z: 0 }

interface SceneProps {
  m: Memory
  openedAt: number
  shake: number
  reduced: boolean
  onOpen: (id: string) => void
}

export function BoxScene(props: SceneProps) {
  // tall canvases look along the box's long side
  const portrait = useThree((s) => s.size.width / Math.max(1, s.size.height) < 0.9)
  return (
    <>
      <Rig portrait={portrait} />
      <hemisphereLight args={['#fff3e4', '#c9b3e6', 1.35]} />
      <directionalLight
        position={[0.55, 1.4, 0.75]}
        intensity={2.1}
        color="#ffe2bf"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.004}
        shadow-camera-left={-0.6}
        shadow-camera-right={0.6}
        shadow-camera-top={0.6}
        shadow-camera-bottom={-0.6}
        shadow-camera-near={0.5}
        shadow-camera-far={3}
      />
      <directionalLight position={[-0.8, 0.6, -0.4]} intensity={0.35} color="#d9c8ff" />
      <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60}>
        <Rummage {...props} portrait={portrait} />
      </Physics>
    </>
  )
}

// ------------------------------------------------------------------ camera

/** Frames the open box (and a bit of the lid) for any canvas shape; on tall screens it looks along the long side. */
function Rig({ portrait }: { portrait: boolean }) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const size = useThree((s) => s.size)
  useLayoutEffect(() => {
    const aspect = size.width / Math.max(1, size.height)
    camera.fov = 30
    camera.aspect = aspect
    camera.near = 0.05
    camera.far = 10
    camera.updateProjectionMatrix()
    const az = portrait ? Math.PI / 2 : 0
    const elev = MathUtils.degToRad(63)
    const target = new Vector3(0, 0.02, 0)
    const dir = new Vector3(Math.sin(az) * Math.cos(elev), Math.sin(elev), Math.cos(az) * Math.cos(elev))
    const pts: Vector3[] = []
    for (const x of [-OUT_W / 2, OUT_W / 2]) for (const z of [-OUT_D / 2, OUT_D / 2]) for (const y of [-0.02, H]) pts.push(new Vector3(x, y, z))
    // the open lid may run off the top; the bottom keeps clear of the buttons
    const v = new Vector3()
    const fits = () => pts.every((p) => (v.copy(p).project(camera), Math.abs(v.x) < 0.9 && v.y < 0.8 && v.y > -0.68))
    let dist = 0.3
    for (; dist < 4; dist += 0.005) {
      camera.position.copy(target).addScaledVector(dir, dist)
      camera.lookAt(target)
      camera.updateMatrixWorld()
      if (fits()) break
    }
    // centre the box in the band between the top and the buttons
    for (let i = 0; i < 40; i++) {
      v.copy(pts[0]).project(camera)
      let lo = 1
      let hi = -1
      for (const p of pts) {
        v.copy(p).project(camera)
        lo = Math.min(lo, v.y)
        hi = Math.max(hi, v.y)
      }
      const off = (hi + lo) / 2 - 0.06
      if (Math.abs(off) < 0.005) break
      const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
      camera.position.addScaledVector(up, off * 0.05)
      camera.updateMatrixWorld()
    }
  }, [camera, size, portrait])
  return null
}

// ------------------------------------------------------------------ the box

/** A sheet of tissue paper tucked in at a corner: up the inside wall, over the rim, hanging down outside. */
function tissueGeometry(width: number, inLen: number, rise: number, over: number, seed: number) {
  const segU = 14
  const segV = 26
  const geo = new PlaneGeometry(1, 1, segU, segV)
  const pos = geo.attributes.position
  const total = inLen + rise + 0.03 + over
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5 // across the sheet
    const v = 0.5 - pos.getY(i) // along it: floor -> up -> over -> down
    let d = v * total
    let x = (u - 0.5) * width * (1 + 0.25 * v) // widens a little as it drapes
    let y: number
    let z: number
    if (d < inLen) {
      // lying on the floor, running toward the wall (z = 0 is the wall face)
      y = 0.004 + d * 0.06
      z = inLen - d
    } else if ((d -= inLen) < rise) {
      y = 0.004 + inLen * 0.06 + d
      z = 0.004
    } else if ((d -= rise) < 0.03) {
      // folding over the rim
      const a = (d / 0.03) * Math.PI
      y = rise + 0.012 + Math.sin(a) * 0.012
      z = 0.004 - (1 - Math.cos(a)) * 0.012
    } else {
      d -= 0.03
      y = rise + 0.012 - d * 0.95
      z = -0.026 - d * 0.18
    }
    // crinkles: a few uneven creases rather than a regular wave
    const crease = (a: number, b: number, c: number) => Math.abs(Math.sin(u * a + v * b + seed * c))
    const n = (crease(9.1, 5.3, 1.7) * 0.0026 + crease(17.3, -11.2, 2.9) * 0.0016 + crease(5.2, 23.7, 0.6) * 0.0012 - 0.0027) * (0.4 + v)
    z += n
    x += Math.sin(v * 7 + seed) * 0.004 * v
    pos.setXYZ(i, x, y, z)
  }
  geo.computeVertexNormals()
  return geo
}

function Shoebox({ color, portrait, reduced, jiggle, onFloorDown }: { color: string; portrait: boolean; reduced: boolean; jiggle: React.RefObject<number>; onFloorDown: (e: ThreeEvent<PointerEvent>) => void }) {
  const mats = useMemo(() => {
    const card = cardTexture(color)
    card.repeat.set(2, 2)
    const lin = liningTexture(color)
    const lining = (rx: number, ry: number) => {
      const t = lin.clone()
      t.repeat.set(rx, ry)
      t.needsUpdate = true
      return new MeshStandardMaterial({ map: t, roughness: 0.95 })
    }
    const { map, alpha } = tableTextures()
    map.wrapS = map.wrapT = RepeatWrapping
    map.repeat.set(2, 2)
    return {
      outer: new MeshStandardMaterial({ map: card, roughness: 0.78 }),
      floor: lining(IN_W / 0.3, IN_D / 0.3),
      long: lining(IN_W / 0.3, H / 0.3),
      short: lining(IN_D / 0.3, H / 0.3),
      lidInner: lining((OUT_W + 0.02) / 0.3, (OUT_D + 0.02) / 0.3),
      rim: new MeshStandardMaterial({ color: mix(color, '#ffffff', 0.35), roughness: 0.7 }),
      skirt: new MeshStandardMaterial({ color: darken(color, 0.1), roughness: 0.8 }),
      ribbon: new MeshStandardMaterial({ color: mix(color, '#fff6ec', 0.7), roughness: 0.35, metalness: 0.05 }),
      tissue: new MeshStandardMaterial({ color: mix(color, '#ffeef4', 0.82), roughness: 0.95, side: DoubleSide, transparent: true, opacity: 0.88 }),
      table: new MeshStandardMaterial({ map, alphaMap: alpha, transparent: true, roughness: 0.6, depthWrite: false }),
    }
  }, [color])
  useEffect(
    () => () =>
      Object.values(mats).forEach((m) => {
        m.map?.dispose()
        m.alphaMap?.dispose()
        m.dispose()
      }),
    [mats],
  )
  const tissues = useMemo(() => [tissueGeometry(0.11, 0.035, H, 0.04, 1.3), tissueGeometry(0.095, 0.03, H, 0.035, 4.1)], [])
  useEffect(() => () => tissues.forEach((t) => t.dispose()), [tissues])

  const group = useRef<Group>(null)
  const hinge = useRef<Group>(null)
  const open = useRef(reduced ? 1 : 0)
  useFrame((state, dt) => {
    open.current = Math.min(1, open.current + dt / 0.9)
    const e = 1 - Math.pow(1 - open.current, 3)
    if (hinge.current) hinge.current.rotation.x = -MathUtils.degToRad(112) * e
    const j = jiggle.current
    if (group.current) {
      if (j > 0) {
        const tt = state.clock.elapsedTime
        group.current.position.set(Math.sin(tt * 55) * 0.007 * j, 0, Math.cos(tt * 47) * 0.005 * j)
        group.current.rotation.y = Math.sin(tt * 38) * 0.012 * j
        jiggle.current = Math.max(0, j - dt * 2.2)
      } else if (group.current.position.x !== 0) {
        group.current.position.set(0, 0, 0)
        group.current.rotation.y = 0
      }
    }
  })

  // lid: hinged on the far edge (from the camera), opened back
  const lidW = portrait ? OUT_D + 0.02 : OUT_W + 0.02
  const lidD = portrait ? OUT_W + 0.02 : OUT_D + 0.02
  const lidAt: [number, number, number] = portrait ? [-OUT_W / 2, H, 0] : [0, H, -OUT_D / 2]
  const skirt = 0.045
  const band = 0.03 // ribbon width
  // the two back corners (away from the camera) get tissue paper
  const corners: { at: [number, number]; rot: number }[] = portrait
    ? [{ at: [-IN_W / 2, -IN_D / 2 + 0.07], rot: Math.PI / 2 }, { at: [-IN_W / 2, IN_D / 2 - 0.08], rot: Math.PI / 2 }]
    : [{ at: [-IN_W / 2 + 0.09, -IN_D / 2], rot: 0 }, { at: [IN_W / 2 - 0.1, -IN_D / 2], rot: 0 }]

  return (
    <group>
      {/* the table it rests on */}
      <mesh rotation-x={-Math.PI / 2} position-y={-0.0215} material={mats.table} receiveShadow renderOrder={-1}>
        <planeGeometry args={[1.25, 0.82]} />
      </mesh>
      <group ref={group}>
        {/* floor */}
        <RoundedBox args={[OUT_W, 0.022, OUT_D]} radius={0.005} smoothness={2} position-y={-0.011} material={mats.outer} receiveShadow castShadow />
        <mesh rotation-x={-Math.PI / 2} position-y={0.0006} material={mats.floor} receiveShadow onPointerDown={onFloorDown}>
          <planeGeometry args={[IN_W, IN_D]} />
        </mesh>
        {/* walls, each with its lining and a rolled rim on top */}
        {[-1, 1].map((s) => (
          <group key={`z${s}`}>
            <RoundedBox args={[OUT_W, H, WALL]} radius={0.005} smoothness={2} position={[0, H / 2, s * (IN_D / 2 + WALL / 2)]} material={mats.outer} castShadow receiveShadow />
            <mesh position={[0, H / 2, s * (IN_D / 2 - 0.0006)]} rotation-y={s > 0 ? Math.PI : 0} material={mats.long} receiveShadow>
              <planeGeometry args={[IN_W, H]} />
            </mesh>
            <RoundedBox args={[OUT_W + 0.004, 0.008, WALL + 0.006]} radius={0.003} smoothness={2} position={[0, H + 0.002, s * (IN_D / 2 + WALL / 2)]} material={mats.rim} castShadow />
            <mesh position={[0, H * 0.5, s * (OUT_D / 2 + 0.0012)]} material={mats.ribbon}>
              <boxGeometry args={[OUT_W + 0.003, band * 0.6, 0.002]} />
            </mesh>
            <RoundedBox args={[WALL, H, IN_D]} radius={0.005} smoothness={2} position={[s * (IN_W / 2 + WALL / 2), H / 2, 0]} material={mats.outer} castShadow receiveShadow />
            <mesh position={[s * (IN_W / 2 - 0.0006), H / 2, 0]} rotation-y={s > 0 ? -Math.PI / 2 : Math.PI / 2} material={mats.short} receiveShadow>
              <planeGeometry args={[IN_D, H]} />
            </mesh>
            <RoundedBox args={[WALL + 0.006, 0.008, IN_D + 0.002]} radius={0.003} smoothness={2} position={[s * (IN_W / 2 + WALL / 2), H + 0.002, 0]} material={mats.rim} castShadow />
            <mesh position={[s * (OUT_W / 2 + 0.0012), H * 0.5, 0]} material={mats.ribbon}>
              <boxGeometry args={[0.002, band * 0.6, OUT_D + 0.003]} />
            </mesh>
          </group>
        ))}
        {/* tissue paper tucked into the back corners */}
        {corners.map((c, i) => (
          <mesh key={i} geometry={tissues[i]} material={mats.tissue} position={[c.at[0], 0, c.at[1]]} rotation-y={c.rot} castShadow receiveShadow />
        ))}
        {/* lid */}
        <group position={lidAt} rotation-y={portrait ? Math.PI / 2 : 0}>
          <group ref={hinge}>
            <RoundedBox args={[lidW, 0.012, lidD]} radius={0.005} smoothness={2} position={[0, 0.006 + skirt - 0.012, lidD / 2]} material={mats.outer} castShadow receiveShadow />
            <mesh rotation-x={Math.PI / 2} position={[0, skirt - 0.0125, lidD / 2]} material={mats.lidInner} receiveShadow>
              <planeGeometry args={[lidW - 0.012, lidD - 0.012]} />
            </mesh>
            {/* skirt */}
            <mesh position={[0, skirt / 2 - 0.006, 0.003]} material={mats.skirt} castShadow>
              <boxGeometry args={[lidW, skirt, 0.006]} />
            </mesh>
            <mesh position={[0, skirt / 2 - 0.006, lidD - 0.003]} material={mats.skirt} castShadow>
              <boxGeometry args={[lidW, skirt, 0.006]} />
            </mesh>
            {[-1, 1].map((s) => (
              <mesh key={s} position={[s * (lidW / 2 - 0.003), skirt / 2 - 0.006, lidD / 2]} material={mats.skirt} castShadow>
                <boxGeometry args={[0.006, skirt, lidD]} />
              </mesh>
            ))}
            {/* ribbon wrapped round the lid: across the top and down both skirts */}
            <mesh position={[0, skirt + 0.0005, lidD / 2]} material={mats.ribbon} castShadow>
              <boxGeometry args={[band, 0.002, lidD + 0.004]} />
            </mesh>
            {[0.0015, lidD - 0.0015].map((z) => (
              <mesh key={z} position={[0, skirt / 2 - 0.004, z + (z < 0.01 ? -0.003 : 0.003)]} material={mats.ribbon}>
                <boxGeometry args={[band, skirt + 0.004, 0.002]} />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    </group>
  )
}

/** Invisible, generous walls: nothing gets out, however hard the box is shaken. */
function Walls() {
  return (
    <RigidBody type="fixed" colliders={false} friction={0.9}>
      <CuboidCollider args={[IN_W / 2 + 0.1, 0.05, IN_D / 2 + 0.1]} position={[0, -0.05, 0]} friction={0.9} />
      <CuboidCollider args={[0.05, 0.8, IN_D / 2 + 0.1]} position={[IN_W / 2 + 0.05, 0.75, 0]} />
      <CuboidCollider args={[0.05, 0.8, IN_D / 2 + 0.1]} position={[-IN_W / 2 - 0.05, 0.75, 0]} />
      <CuboidCollider args={[IN_W / 2 + 0.1, 0.8, 0.05]} position={[0, 0.75, IN_D / 2 + 0.05]} />
      <CuboidCollider args={[IN_W / 2 + 0.1, 0.8, 0.05]} position={[0, 0.75, -IN_D / 2 - 0.05]} />
    </RigidBody>
  )
}

// ------------------------------------------------------------------ rummaging

type Gesture =
  | { kind: 'press' | 'hold'; id: string; pid: number; x0: number; y0: number; t0: number; cx: number; cy: number }
  | { kind: 'brush'; pid: number; cx: number; cy: number }

const r4 = (n: number) => Math.round(n * 10000) / 10000

function scatter(i: number): Spawn {
  const yaw = Math.random() * Math.PI * 2
  const q = new Quaternion().setFromEuler(new Euler((Math.random() - 0.5) * 0.3, yaw, (Math.random() - 0.5) * 0.3, 'YXZ'))
  return {
    p: [(Math.random() - 0.5) * (IN_W - 0.12), 0.03 + i * 0.02, (Math.random() - 0.5) * (IN_D - 0.1)],
    q: [q.x, q.y, q.z, q.w],
    drop: false,
  }
}

/** New things start just above the top of the view, so you see them fall the whole way in. */
function dropIn(camera: Camera): Spawn {
  const q = new Quaternion().setFromEuler(new Euler((Math.random() - 0.5) * 0.9, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.9, 'YXZ'))
  const x = (Math.random() - 0.5) * IN_W * 0.45
  const z = (Math.random() - 0.5) * IN_D * 0.3
  const v = new Vector3()
  let y = 0.12
  for (; y < 1; y += 0.01) if (v.set(x, y, z).project(camera).y > 1.05) break
  return { p: [x, y + 0.03, z], q: [q.x, q.y, q.z, q.w], drop: true }
}

const inside = (p: Pose['p']) => Math.abs(p[0]) < IN_W / 2 - 0.01 && Math.abs(p[2]) < IN_D / 2 - 0.01 && p[1] > -0.005 && p[1] < 0.5

function Rummage({ m, openedAt, shake, portrait, reduced, onOpen }: SceneProps & { portrait: boolean }) {
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const items = useRef(new Map<string, ItemHandle>())
  const spawns = useRef(new Map<string, Spawn>())
  const poses = useRef(new Map<string, Pose>())
  const gesture = useRef<Gesture | null>(null)
  const hand = useRef<RapierRigidBody>(null)
  const handMark = useRef<Mesh>(null)
  const jiggle = useRef(0)
  const dirty = useRef(performance.now())
  const hovered = useRef<string | null>(null)
  const holdTimer = useRef(0)
  const puff = useRef<((x: number, y: number, z: number) => void) | null>(null)

  // working state for the held thing
  const held = useRef({ target: new Vector3(), offset: new Vector2(), yaw: new Quaternion(), tilt: new Vector2(), hist: [] as { p: Vector3; t: number }[], y: 0.08 })
  const handTarget = useRef(new Vector3())

  const spawnOf = (t: Thing, i: number) => {
    let s = spawns.current.get(t.id)
    if (!s) {
      if (t.pose && inside(t.pose.p)) s = { p: t.pose.p, q: t.pose.q, drop: false }
      else if (t.at >= openedAt) s = dropIn(camera)
      else s = scatter(i)
      spawns.current.set(t.id, s)
    }
    return s
  }

  const register = useCallback((h: ItemHandle | null, id: string) => {
    if (h) items.current.set(id, h)
    else items.current.delete(id)
  }, [])

  // ---------------------------------------------------------------- pointer → world
  const ray = useMemo(() => new Raycaster(), [])
  const plane = useMemo(() => new Plane(new Vector3(0, 1, 0), 0), [])
  const ndc = useMemo(() => new Vector2(), [])
  const hitAt = useCallback(
    (cx: number, cy: number, y: number, out: Vector3) => {
      const r = gl.domElement.getBoundingClientRect()
      ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      plane.constant = -y
      return ray.ray.intersectPlane(plane, out)
    },
    [gl, camera, ray, plane, ndc],
  )

  const cursor = useCallback(() => {
    const g = gesture.current
    gl.domElement.style.cursor = g && g.kind !== 'press' ? 'grabbing' : hovered.current ? 'grab' : 'default'
  }, [gl])

  const startHold = useCallback(() => {
    const g = gesture.current
    if (!g || g.kind !== 'press') return
    const h = items.current.get(g.id)
    const b = h?.body.current
    if (!h || !b) return (gesture.current = null)
    const p = b.translation()
    const r = b.rotation()
    const q = new Quaternion(r.x, r.y, r.z, r.w)
    const ax = new Vector3(1, 0, 0).applyQuaternion(q)
    const s = held.current
    s.yaw.setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(-ax.z, ax.x))
    s.y = MathUtils.clamp(p.y + 0.07, 0.075, 0.3)
    const hit = hitAt(g.cx, g.cy, s.y, new Vector3())
    s.offset.set(hit ? p.x - hit.x : 0, hit ? p.z - hit.z : 0)
    s.target.set(p.x, s.y, p.z)
    s.tilt.set(0, 0)
    s.hist = []
    h.dropping = false
    b.setGravityScale(1, false)
    b.setLinearDamping(0.5)
    b.setBodyType(KINEMATIC as never, true)
    gesture.current = { ...g, kind: 'hold' }
    cursor()
  }, [hitAt, cursor])

  const release = useCallback(() => {
    const g = gesture.current
    gesture.current = null
    clearTimeout(holdTimer.current)
    if (!g) return
    if (g.kind === 'brush') {
      hand.current?.setTranslation(HAND_PARK, false)
      if (handMark.current) handMark.current.visible = false
    } else if (g.kind === 'hold') {
      const b = items.current.get(g.id)?.body.current
      if (b) {
        const hist = held.current.hist
        const now = performance.now()
        const last = hist[hist.length - 1]
        const old = hist.find((s) => now - s.t < 90) ?? hist[0]
        const v = new Vector3()
        if (last && old && last !== old) v.subVectors(last.p, old.p).divideScalar(Math.max(0.016, (last.t - old.t) / 1000))
        v.y = Math.min(0, v.y)
        if (v.length() > 1.4) v.setLength(1.4)
        b.setBodyType(DYNAMIC as never, true)
        b.setLinvel({ x: v.x, y: v.y, z: v.z }, true)
        b.setAngvel({ x: v.z * 5, y: (Math.random() - 0.5) * 1.5, z: -v.x * 5 }, true)
      }
    } else if (g.kind === 'press') {
      onOpen(g.id)
    }
    dirty.current = performance.now()
    cursor()
  }, [onOpen, cursor])

  const onGrab = useCallback(
    (e: ThreeEvent<PointerEvent>, id: string) => {
      if (gesture.current || e.button > 0) return
      e.stopPropagation()
      gesture.current = { kind: 'press', id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), cx: e.clientX, cy: e.clientY }
      clearTimeout(holdTimer.current)
      holdTimer.current = window.setTimeout(startHold, 200)
    },
    [startHold],
  )

  const onFloorDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      if (gesture.current || e.button > 0) return
      e.stopPropagation()
      const p = hitAt(e.clientX, e.clientY, 0.022, new Vector3())
      if (!p || !hand.current) return
      clampIn(p, 0.03, 0.03)
      handTarget.current.copy(p)
      hand.current.setTranslation({ x: p.x, y: p.y, z: p.z }, true)
      gesture.current = { kind: 'brush', pid: e.pointerId, cx: e.clientX, cy: e.clientY }
      cursor()
    },
    [hitAt, cursor],
  )

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const g = gesture.current
      if (!g || e.pointerId !== g.pid) return
      g.cx = e.clientX
      g.cy = e.clientY
      if (g.kind === 'press' && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 6) startHold()
      else if (g.kind === 'brush') {
        const p = hitAt(e.clientX, e.clientY, 0.022, new Vector3())
        if (p) handTarget.current.copy(clampIn(p, 0.03, 0.03))
      }
    }
    const up = (e: PointerEvent) => {
      const g = gesture.current
      if (!g || e.pointerId !== g.pid) return
      if (g.kind === 'press' && (performance.now() - g.t0 > 260 || Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 6)) {
        gesture.current = null
        clearTimeout(holdTimer.current)
        return
      }
      release()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      clearTimeout(holdTimer.current)
    }
  }, [hitAt, startHold, release])

  const onHover = useCallback(
    (id: string | null) => {
      hovered.current = id
      cursor()
    },
    [cursor],
  )

  // ---------------------------------------------------------------- physics-rate control
  const tmp = useMemo(() => ({ v: new Vector3(), n: new Vector3(), q: new Quaternion(), e: new Euler() }), [])
  useBeforePhysicsStep((world) => {
    const dt = world.timestep
    const g = gesture.current
    const now = performance.now()
    if (g?.kind === 'hold') {
      const h = items.current.get(g.id)
      const b = h?.body.current
      if (h && b) {
        const s = held.current
        const hit = hitAt(g.cx, g.cy, s.y, tmp.n)
        if (hit) s.target.set(hit.x + s.offset.x, s.y, hit.z + s.offset.y)
        const p = b.translation()
        tmp.v.set(p.x, p.y, p.z)
        const k = 1 - Math.exp(-dt * 22)
        tmp.n.copy(tmp.v).lerp(s.target, k)
        // keep it inside, allowing for how it is turned
        const yawAngle = 2 * Math.atan2(s.yaw.y, s.yaw.w)
        const c = Math.abs(Math.cos(yawAngle))
        const sn = Math.abs(Math.sin(yawAngle))
        clampIn(tmp.n, (c * h.size[0] + sn * h.size[2]) / 2 + 0.004, (sn * h.size[0] + c * h.size[2]) / 2 + 0.004)
        const vx = (tmp.n.x - p.x) / dt
        const vz = (tmp.n.z - p.z) / dt
        s.tilt.x = MathUtils.lerp(s.tilt.x, MathUtils.clamp(vz * 0.3, -0.35, 0.35), 0.2)
        s.tilt.y = MathUtils.lerp(s.tilt.y, MathUtils.clamp(-vx * 0.3, -0.35, 0.35), 0.2)
        tmp.q.setFromEuler(tmp.e.set(s.tilt.x, 0, s.tilt.y)).multiply(s.yaw)
        b.setNextKinematicTranslation({ x: tmp.n.x, y: tmp.n.y, z: tmp.n.z })
        b.setNextKinematicRotation({ x: tmp.q.x, y: tmp.q.y, z: tmp.q.z, w: tmp.q.w })
        s.hist.push({ p: tmp.n.clone(), t: now })
        if (s.hist.length > 12) s.hist.shift()
      }
    } else if (g?.kind === 'brush' && hand.current) {
      const p = hand.current.translation()
      tmp.v.set(p.x, p.y, p.z).lerp(handTarget.current, 1 - Math.exp(-dt * 26))
      hand.current.setNextKinematicTranslation({ x: tmp.v.x, y: tmp.v.y, z: tmp.v.z })
    }
    // things still falling in flutter a little, like paper
    for (const h of items.current.values()) {
      if (!h.dropping) continue
      const b = h.body.current
      if (!b) continue
      const p = b.translation()
      const age = (now - h.droppedAt) / 1000
      const v = b.linvel()
      if (p.y < 0.06 || age > 4 || (age > 0.4 && Math.abs(v.y) < 0.04)) {
        h.dropping = false
        puff.current?.(p.x, p.y, p.z)
        b.setGravityScale(1, true)
        b.setLinearDamping(0.5)
        b.setAngularDamping(0.9)
        dirty.current = now
        continue
      }
      const sway = Math.sin(age * 6 + h.size[0] * 90) * 0.3
      b.setLinvel({ x: v.x + (sway - v.x) * dt * 4, y: v.y, z: v.z }, true)
      // rock like a falling leaf, but come to rest face up
      const r = b.rotation()
      const up = tmp.v.set(0, 1, 0).applyQuaternion(tmp.q.set(r.x, r.y, r.z, r.w))
      const w = b.angvel()
      const rock = Math.sin(age * 5.5) * 1.6
      b.setAngvel({ x: w.x + (-up.z * 5 + rock - w.x) * dt * 5, y: w.y, z: w.z + (up.x * 5 + rock * 0.6 - w.z) * dt * 5 }, true)
    }
  })

  // ---------------------------------------------------------------- bookkeeping: poses, escapes, saving
  const acc = useRef(0)
  useFrame((_, dt) => {
    const g = gesture.current
    if (handMark.current && hand.current) {
      const on = g?.kind === 'brush'
      handMark.current.visible = on
      if (on) {
        const p = hand.current.translation()
        handMark.current.position.set(p.x, 0.004, p.z)
      }
    }
    acc.current += dt
    if (acc.current < 0.25) return
    acc.current = 0
    let moving = false
    for (const h of items.current.values()) {
      const b = h.body.current
      if (!b) continue
      if (g && g.kind !== 'brush' && g.id === h.id) {
        moving = true
        continue
      }
      const p = b.translation()
      if (!h.dropping && (Math.abs(p.x) > IN_W / 2 || Math.abs(p.z) > IN_D / 2 || p.y < -0.03 || p.y > 1.2)) {
        // slipped out somehow: put it back on top
        b.setTranslation({ x: (Math.random() - 0.5) * IN_W * 0.5, y: 0.3, z: (Math.random() - 0.5) * IN_D * 0.5 }, true)
        b.setLinvel({ x: 0, y: 0, z: 0 }, true)
        moving = true
        continue
      }
      const r = b.rotation()
      poses.current.set(h.id, { p: [r4(p.x), r4(p.y), r4(p.z)], q: [r4(r.x), r4(r.y), r4(r.z), r4(r.w)] })
      if (h.dropping || (!b.isSleeping() && b.linvel().y ** 2 + b.linvel().x ** 2 + b.linvel().z ** 2 > 0.0004)) moving = true
    }
    const now = performance.now()
    if (dirty.current && (!moving || now - dirty.current > 6000)) {
      dirty.current = 0
      save()
    }
  })

  const mid = m.id
  const save = useCallback(() => {
    if (poses.current.size) useStore.getState().setPoses(mid, Object.fromEntries(poses.current))
  }, [mid])
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => () => saveRef.current(), [])

  // ---------------------------------------------------------------- shake
  useEffect(() => {
    if (!shake) return
    sfx.shake()
    jiggle.current = 1
    const g = gesture.current
    for (const h of items.current.values()) {
      const b = h.body.current
      if (!b || (g && g.kind !== 'brush' && g.id === h.id)) continue
      const r = () => Math.random() - 0.5
      b.setLinvel({ x: r() * 0.9, y: 0.9 + Math.random() * 0.9, z: r() * 0.7 }, true)
      b.setAngvel({ x: r() * 16, y: r() * 10, z: r() * 16 }, true)
    }
    dirty.current = performance.now()
  }, [shake])

  return (
    <>
      <Shoebox color={m.color} portrait={portrait} reduced={reduced} jiggle={jiggle} onFloorDown={onFloorDown} />
      <Walls />
      <RigidBody ref={hand} type="kinematicPosition" colliders={false} position={[HAND_PARK.x, HAND_PARK.y, HAND_PARK.z]}>
        <BallCollider args={[0.032]} friction={0.4} />
      </RigidBody>
      <mesh ref={handMark} rotation-x={-Math.PI / 2} visible={false} renderOrder={10}>
        <ringGeometry args={[0.026, 0.034, 32]} />
        <meshBasicMaterial color="#fffaf5" transparent opacity={0.85} depthTest={false} />
      </mesh>
      <Puffs api={puff} />
      {m.things.map((t, i) => (
        <Item key={t.id} t={t} spawn={spawnOf(t, i)} register={register} onGrab={onGrab} onHover={onHover} />
      ))}
    </>
  )
}

/** A soft puff of dust where something lands. */
function Puffs({ api }: { api: React.RefObject<((x: number, y: number, z: number) => void) | null> }) {
  const tex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const gr = g.createRadialGradient(32, 32, 4, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,250,240,0)')
    gr.addColorStop(0.55, 'rgba(255,250,240,0.9)')
    gr.addColorStop(1, 'rgba(255,250,240,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, 64, 64)
    return new CanvasTexture(c)
  }, [])
  const pool = useMemo(
    () => Array.from({ length: 3 }, () => ({ mat: new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }), t: 1, mesh: null as Mesh | null })),
    [tex],
  )
  useEffect(() => () => (tex.dispose(), pool.forEach((p) => p.mat.dispose())), [tex, pool])
  useEffect(() => {
    api.current = (x, y, z) => {
      const p = pool.reduce((a, b) => (b.t > a.t ? b : a))
      p.t = 0
      p.mesh?.position.set(x, y + 0.004, z)
    }
    return () => void (api.current = null)
  }, [api, pool])
  useFrame((_, dt) => {
    for (const p of pool) {
      if (p.t >= 1 || !p.mesh) continue
      p.t = Math.min(1, p.t + dt / 0.6)
      const e = 1 - Math.pow(1 - p.t, 3)
      p.mesh.scale.setScalar(0.04 + e * 0.16)
      p.mat.opacity = 0.75 * (1 - p.t)
      p.mesh.visible = p.t < 1
    }
  })
  return (
    <>
      {pool.map((p, i) => (
        <mesh key={i} ref={(m) => void (p.mesh = m)} rotation-x={-Math.PI / 2} material={p.mat} visible={false} renderOrder={5}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </>
  )
}

function clampIn(p: Vector3, hx: number, hz: number) {
  p.x = MathUtils.clamp(p.x, -IN_W / 2 + hx, IN_W / 2 - hx)
  p.z = MathUtils.clamp(p.z, -IN_D / 2 + hz, IN_D / 2 - hz)
  return p
}

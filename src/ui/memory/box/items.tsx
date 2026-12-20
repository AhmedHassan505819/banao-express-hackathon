import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { sfx } from '../../../sound/sfx'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BackSide, BoxGeometry, MeshStandardMaterial, PlaneGeometry, type BufferGeometry, type Texture } from 'three'
import type { Thing } from '../../../memories'
import { buildLook, lookKey, type Look } from './textures'

/** What the rummaging hand needs to know about each thing in the box. */
export interface ItemHandle {
  id: string
  body: RefObject<RapierRigidBody | null>
  size: [number, number, number]
  /** Still falling in after being added. */
  dropping: boolean
  droppedAt: number
}

export interface Spawn {
  p: [number, number, number]
  q: [number, number, number, number]
  drop: boolean
}

/** Builds (and rebuilds, when the words change) the textures for a thing. Keeps the old look until the new one is ready. */
function useLook(t: Thing) {
  const key = lookKey(t)
  const [look, setLook] = useState<Look | null>(null)
  const tRef = useRef(t)
  tRef.current = t
  useEffect(() => {
    let live = true
    buildLook(tRef.current)
      .then((l) => (live ? setLook(l) : disposeLook(l)))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [key])
  useEffect(() => () => void (look && disposeLook(look)), [look])
  return look
}

function disposeLook(l: Look) {
  l.top.dispose()
  if (typeof l.back !== 'string') l.back.dispose()
}

const geos = new Map<string, BufferGeometry>()
/** A thin box whose top face is its own material group (group 0), the rest group 1: two draw calls. */
function cardGeometry(w: number, h: number, d: number) {
  const key = `${w.toFixed(4)}:${h}:${d.toFixed(4)}`
  const hit = geos.get(key)
  if (hit) return hit
  const g = new BoxGeometry(w, h, d)
  const idx = Array.from(g.index!.array)
  const order = [2, 0, 1, 3, 4, 5] // +y first
  g.setIndex(order.flatMap((f) => idx.slice(f * 6, f * 6 + 6)))
  g.clearGroups()
  g.addGroup(0, 6, 0)
  g.addGroup(6, 30, 1)
  geos.set(key, g)
  return g
}

const planes = new Map<string, BufferGeometry>()
function flatPlane(w: number, d: number) {
  const key = `${w.toFixed(4)}:${d.toFixed(4)}`
  const hit = planes.get(key)
  if (hit) return hit
  const g = new PlaneGeometry(w, d)
  g.rotateX(-Math.PI / 2)
  planes.set(key, g)
  return g
}

interface ItemProps {
  t: Thing
  spawn: Spawn
  register: (h: ItemHandle | null, id: string) => void
  onGrab: (e: ThreeEvent<PointerEvent>, id: string) => void
  onHover: (id: string | null) => void
}

/** One thing in the box: waits for its look (photo, caption, cut-out), then drops into the physics world. */
export function Item(props: ItemProps) {
  const look = useLook(props.t)
  if (!look) return null
  return <ItemBody {...props} look={look} />
}

function ItemBody({ t, spawn, register, onGrab, onHover, look }: ItemProps & { look: Look }) {
  const body = useRef<RapierRigidBody>(null)
  const lastKnock = useRef(0)
  const [w, h, d] = look.size
  // rapier re-applies body options whenever these values change, so they are fixed at birth
  const [init] = useState(() => ({
    spin: (spawn.drop ? [(Math.random() - 0.5) * 2, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 2] : [0, 0, 0]) as [number, number, number],
    lin: spawn.drop ? 4.5 : 0.5,
    ang: spawn.drop ? 1.2 : 0.9,
    grav: spawn.drop ? 0.25 : 1,
  }))

  useEffect(() => {
    const handle: ItemHandle = { id: t.id, body, size: look.size, dropping: spawn.drop, droppedAt: performance.now() }
    register(handle, t.id)
    return () => register(null, t.id)
    // the body is made once; later looks (new words) only swap textures
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mats = useMemo(() => {
    const top = new MeshStandardMaterial({ map: look.top, roughness: look.rough, metalness: 0, alphaTest: look.cutout ? 0.5 : 0 })
    const back =
      typeof look.back === 'string'
        ? new MeshStandardMaterial({ color: look.back, roughness: 0.85 })
        : new MeshStandardMaterial({ map: look.back as Texture, roughness: 0.85, alphaTest: 0.5, side: BackSide })
    return { top, back }
  }, [look])
  useEffect(() => () => (mats.top.dispose(), mats.back.dispose()), [mats])

  const events = {
    onPointerDown: (e: ThreeEvent<PointerEvent>) => onGrab(e, t.id),
    onPointerOver: (e: ThreeEvent<PointerEvent>) => (e.stopPropagation(), onHover(t.id)),
    onPointerOut: () => onHover(null),
  }

  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={spawn.p}
      quaternion={spawn.q}
      ccd
      canSleep
      linearDamping={init.lin}
      angularDamping={init.ang}
      gravityScale={init.grav}
      angularVelocity={init.spin}
      userData={{ thing: t.id }}
      onCollisionEnter={() => {
        // a knock as it lands or hits something, as loud as it was moving
        const b = body.current
        if (!b) return
        const v = b.linvel()
        const speed = Math.hypot(v.x, v.y, v.z)
        const now = performance.now()
        if (speed < 0.12 || now - lastKnock.current < 70) return
        lastKnock.current = now
        sfx.knock(speed / 1.4)
      }}
    >
      <CuboidCollider args={[w / 2, Math.max(h, 0.005) / 2, d / 2]} friction={0.8} restitution={0.1} density={look.density} />
      {look.cutout ? (
        <group {...events}>
          <mesh geometry={flatPlane(w, d)} material={mats.top} position-y={h / 2} castShadow receiveShadow />
          <mesh geometry={flatPlane(w, d)} material={mats.back} position-y={-h / 2} receiveShadow />
        </group>
      ) : (
        <mesh geometry={cardGeometry(w, h, d)} material={[mats.top, mats.back]} castShadow receiveShadow {...events} />
      )}
    </RigidBody>
  )
}

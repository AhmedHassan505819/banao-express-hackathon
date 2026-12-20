import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeElements, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { Box3, Color, MathUtils, Mesh, MeshBasicMaterial, Object3D, Quaternion as THREE_Q, Vector3 } from 'three'
import { goToSleep, useHome } from '../home'
import { leanBack, leanTo } from '../inspect'
import { sfx } from '../sound/sfx'
import { useStore } from '../store'
import { Label } from './Label'
import { Model, useModel, type ModelName } from './Model'

/**
 * Furniture you can use: drawers slide out (there's always something in them), the wardrobe's
 * doors swing open, lamps switch on and off, and the bed puts you to sleep until morning.
 */

/** How far each drawer slides out, in metres. */
const DRAWERS: Partial<Record<ModelName, number>> = { dresser: 0.3, nightstand: 0.26, desk: 0.38 }
const DOORS: readonly string[] = ['wardrobe']
/** Things with a bulb or a flame that can be switched off. */
export const LIGHT_ONLY: readonly string[] = ['pendant_lamp', 'floor_lamp', 'desk_lamp', 'string_lights', 'lantern', 'candles']

type Props = ThreeElements['group'] & { name: ModelName; accent?: string; room: string; index: number; lampKeys: string[] }

export function Decor({ room, index, name, accent, lampKeys, ...props }: Props) {
  const interactive = name in DRAWERS || DOORS.includes(name) || LIGHT_ONLY.includes(name) || name === 'bed'
  if (!interactive) return <Model name={name} accent={accent} {...props} />
  return <Usable room={room} index={index} name={name} accent={accent} lampKeys={lampKeys} {...props} />
}

const MOVING = /^(drawer_\d+|door_[lr])_pivot$/

function Usable({ room, index, name, accent, lampKeys, ...props }: Props) {
  const object = useModel(name, accent)
  const base = `${room}:${index}`
  const open = useHome((s) => s.open)
  const lit = useHome((s) => s.lights[base] !== false)
  const idle = useStore((s) => s.phase === 'idle' && !s.held)
  const asleep = useHome((s) => s.sleeping !== 'awake')
  const [hover, setHover] = useState<string | null>(null)
  useCursor(!!hover && idle && !asleep)

  const isLamp = LIGHT_ONLY.includes(name)
  const slide = DRAWERS[name]

  const parts = useMemo(() => {
    const list: { obj: Object3D; z0: number; ry0: number }[] = []
    object.traverse((o) => MOVING.test(o.name) && list.push({ obj: o, z0: o.position.z, ry0: o.rotation.y }))
    list.sort((a, b) => b.obj.position.y - a.obj.position.y) // top drawer first
    return list
  }, [object])

  // each lamp gets its own bulb material, so switching one off doesn't darken its twin across the room
  const bulbs = useMemo(() => {
    if (!isLamp) return []
    const out: { mat: MeshBasicMaterial; on: Color }[] = []
    const seen = new Map<MeshBasicMaterial, MeshBasicMaterial>()
    object.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.material instanceof MeshBasicMaterial) || o.material.toneMapped) return
      let mine = seen.get(o.material)
      if (!mine) {
        mine = o.material.clone()
        seen.set(o.material, mine)
        out.push({ mat: mine, on: mine.color.clone() })
      }
      o.material = mine
    })
    return out
  }, [object, isLamp])

  // where to show the hint: above the piece, or below it if it hangs from the ceiling
  const labelAt = useMemo((): [number, number, number] => {
    const b = new Box3()
    object.updateWorldMatrix(false, true)
    object.traverse((o) => {
      if (o instanceof Mesh && o.geometry) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
        b.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld))
      }
    })
    const inv = object.matrixWorld.clone().invert()
    b.applyMatrix4(inv)
    const hanging = b.max.y < 0.05
    return [0, hanging ? b.min.y - 0.15 : Math.min(b.max.y + 0.2, 2.5), Math.max(0, b.max.z) + 0.1]
  }, [object])

  const level = useRef(lit ? 1 : 0)
  useFrame((_, dt) => {
    for (const p of parts) {
      const key = `${base}:${p.obj.name}`
      const isOpen = !!open[key]
      const peek = hover === p.obj.name && idle && !isOpen ? 1 : 0
      if (p.obj.name.startsWith('drawer')) {
        p.obj.position.z = MathUtils.damp(p.obj.position.z, p.z0 + (isOpen ? slide ?? 0.3 : 0.015 * peek), 7, dt)
      } else {
        const dir = p.obj.name === 'door_l_pivot' ? -1 : 1
        p.obj.rotation.y = MathUtils.damp(p.obj.rotation.y, p.ry0 + dir * (isOpen ? 1.75 : 0.05 * peek), 5, dt)
      }
    }
    if (bulbs.length) {
      level.current = MathUtils.damp(level.current, lit ? 1 : 0, 10, dt)
      for (const b of bulbs) b.mat.color.copy(b.on).multiplyScalar(0.1 + 0.9 * level.current)
    }
  })

  /** Step up to look in when something opens; back to the middle once it's all shut. */
  const look = (pivotName: string | null, opening: boolean) => {
    const home = useHome.getState()
    const stillOpen = Object.entries(home.open).some(([k, v]) => v && k.startsWith(`${room}:`))
    if (!opening) {
      if (!stillOpen) leanBack()
      return
    }
    const node = pivotName ? object.getObjectByName(pivotName) : object
    if (!node) return
    const at = node.getWorldPosition(new Vector3())
    const front = new Vector3(0, 0, 1).applyQuaternion(object.getWorldQuaternion(new THREE_Q()))
    front.y = 0
    front.normalize()
    if (slide !== undefined) leanTo(at.addScaledVector(front, slide * 0.6), front, 1.05, 0.95)
    else leanTo(at.setY(1.15).addScaledVector(front, 0.3), front, 1.9, 0.35)
  }

  const pivotOf = (o: Object3D | null) => {
    for (let p = o; p && p !== object; p = p.parent) if (MOVING.test(p.name)) return p.name
    return null
  }

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6 || !idle || asleep) return
    const home = useHome.getState()
    if (isLamp) {
      home.toggleLight(base)
      sfx.lampSwitch(!lit)
      return
    }
    if (name === 'bed') {
      setHover(null)
      void goToSleep(lampKeys)
      return
    }
    const hit = pivotOf(e.object)
    if (slide !== undefined) {
      // a drawer: that one; the cabinet itself: the top one that's shut (or shut them all)
      const target = hit ?? parts.find((p) => !home.open[`${base}:${p.obj.name}`])?.obj.name
      if (target) {
        const to = !home.open[`${base}:${target}`]
        home.toggleOpen(`${base}:${target}`, to)
        sfx.drawer(to)
        look(target, to)
      } else {
        for (const p of parts) home.toggleOpen(`${base}:${p.obj.name}`, false)
        sfx.drawer(false)
        look(null, false)
      }
      return
    }
    // the wardrobe: one door, or both from the frame
    const keys = hit ? [hit] : parts.map((p) => p.obj.name)
    const to = !keys.every((k) => home.open[`${base}:${k}`])
    for (const k of keys) home.toggleOpen(`${base}:${k}`, to)
    sfx.cupboard(to)
    look(null, to)
  }

  const anyOpen = parts.some((p) => open[`${base}:${p.obj.name}`])
  const hint = isLamp
    ? lit
      ? 'Switch off'
      : 'Switch on'
    : name === 'bed'
      ? 'Go to sleep'
      : hover && hover !== 'body'
        ? open[`${base}:${hover}`]
          ? 'Close'
          : 'Open'
        : anyOpen
          ? 'Close'
          : 'Open'

  return (
    <group {...props}>
      <group
        onClick={click}
        onPointerMove={(e) => {
          e.stopPropagation()
          const p = pivotOf(e.object) ?? 'body'
          if (p !== hover) setHover(p)
        }}
        onPointerOut={() => setHover(null)}
      >
        <primitive object={object} />
      </group>
      {hover && idle && !asleep && <Label text={hint} position={labelAt} height={0.17} />}
    </group>
  )
}

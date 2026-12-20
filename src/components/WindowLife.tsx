import { useCursor } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { BufferAttribute, DoubleSide, MathUtils, PlaneGeometry, type Group } from 'three'
import { useHome } from '../home'
import { sfx } from '../sound/sfx'
import { useStore } from '../store'
import { Label } from './Label'
import { ambient, tickAmbient } from '../ambient'
import { curtainTexture } from '../textures'
import { drawWindowView } from '../windowView'

/** Runs the weather once a frame and repaints the view outside (about 30 times a second). */
export function AmbientDriver() {
  const since = useRef(0)
  useFrame((_, dt) => {
    const step = Math.min(dt, 0.1) // a background tab can hand us a huge dt; don't fast-forward
    tickAmbient(step)
    since.current += step
    if (since.current > 1 / 30) {
      since.current = 0
      drawWindowView()
    }
  })
  return null
}

/** A curtain hanging from the rod: soft folds that billow into the room when the breeze picks up. */
export function Curtain({ side, length, accent }: { side: 1 | -1; length: number; accent: string }) {
  const width = 0.46
  const geometry = useMemo(() => new PlaneGeometry(width, length, 12, 22), [length])
  const rest = useMemo(() => Float32Array.from(geometry.attributes.position.array), [geometry])

  useFrame(() => {
    const pos = geometry.attributes.position as BufferAttribute
    const { time: t, breeze } = ambient
    for (let i = 0; i < pos.count; i++) {
      const x0 = rest[i * 3]
      const y0 = rest[i * 3 + 1]
      const u = x0 / width + 0.5 // across, 0..1
      const v = (length / 2 - y0) / length // 0 at the rod, 1 at the hem
      const folds = Math.sin(u * Math.PI * 6) * 0.028 * (1 - v * 0.35)
      const billow = Math.pow(v, 1.6) * (0.02 + 0.17 * breeze) * (0.65 + 0.35 * Math.sin(t * 1.4 + v * 2 + side))
      const ripple = Math.sin(t * 3.2 + v * 7 + u * 4) * 0.014 * breeze * v
      const drift = Math.pow(v, 2) * 0.05 * breeze * Math.sin(t * 0.9 + side * 2) // hem swings sideways a little
      pos.setXYZ(i, x0 + drift, y0, folds + billow + ripple)
    }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  })

  return (
    <mesh geometry={geometry} castShadow receiveShadow>
      <meshStandardMaterial map={curtainTexture(accent)} roughness={0.95} side={DoubleSide} />
    </mesh>
  )
}

/** The pair of curtains: click either to draw them across the window or open them again. */
export function Curtains({ w, h, accent }: { w: number; h: number; accent: string }) {
  const room = useStore((s) => s.room)
  const idle = useStore((s) => s.phase === 'idle' && !s.held)
  const drawn = useHome((s) => !!s.curtains[room])
  const [hover, setHover] = useState(false)
  useCursor(hover && idle)
  const left = useRef<Group>(null)
  const right = useRef<Group>(null)
  const openX = w / 2 + 0.33
  const shutX = w / 4 + 0.03
  const shutScale = (w / 2 + 0.16) / 0.46

  useFrame((_, dt) => {
    for (const [g, s] of [[left.current, -1], [right.current, 1]] as const) {
      if (!g) continue
      g.position.x = MathUtils.damp(g.position.x, s * (drawn ? shutX : openX - (hover && idle ? 0.04 : 0)), 3.2, dt)
      g.scale.x = MathUtils.damp(g.scale.x, drawn ? shutScale : 1, 3.2, dt)
    }
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6 || !idle) return
    useHome.getState().toggleCurtains(room)
    sfx.curtains()
  }

  return (
    <>
      {([-1, 1] as const).map((s) => (
        <group
          key={s}
          ref={s < 0 ? left : right}
          position={[s * openX, -0.2, 0.13]}
          onClick={click}
          onPointerOver={(e) => (e.stopPropagation(), setHover(true))}
          onPointerOut={() => setHover(false)}
        >
          <Curtain side={s} length={h + 0.85} accent={accent} />
        </group>
      ))}
      {hover && idle && <Label text={drawn ? 'Open the curtains' : 'Draw the curtains'} position={[0, h / 2 + 0.05, 0.3]} height={0.17} />}
    </>
  )
}

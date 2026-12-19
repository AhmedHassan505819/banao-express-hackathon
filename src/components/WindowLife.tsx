import { useTexture } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, useState } from 'react'
import { BufferAttribute, DoubleSide, Group, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { ambient, shooMagpie, tickAmbient } from '../ambient'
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

const POSES = ['magpie', 'magpie-peek', 'magpie-wave', 'magpie-cheer'].map((p) => `${import.meta.env.BASE_URL}mascot/${p}.webp`)
const SIZE = 0.36

/** Every so often the magpie hops onto the windowsill, looks around, and flies off (or when clicked). */
export function MagpieVisitor({ sillY, span }: { sillY: number; span: number }) {
  const textures = useTexture(POSES, (ts) => ts.forEach((t) => (t.colorSpace = SRGBColorSpace)))
  const group = useRef<Group>(null)
  const material = useMemo(() => new MeshBasicMaterial({ transparent: true, alphaTest: 0.3, toneMapped: false, color: '#f4efe9' }), [])
  const [hover, setHover] = useState(false)
  const pose = useRef(-1)

  useFrame(() => {
    const g = group.current
    if (!g) return
    const m = ambient.magpie
    if (!m) {
      g.visible = false
      return
    }
    const t = ambient.time
    const age = t - m.since
    const x = m.x * span
    g.visible = true

    let px = x
    let py = 0
    let scale = 1
    let tilt = 0
    if (age < 0.7) {
      // flies in from the side and lands with a little bounce
      const k = age / 0.7
      px = x + (1 - k) * 0.9
      py = Math.sin(k * Math.PI) * 0.25 + (1 - k) * 0.3
      tilt = (1 - k) * 0.4
    } else if (m.leaving !== null) {
      const k = Math.min(1, (t - m.leaving) / 1.1)
      px = x - k * 1.2
      py = k * k * 0.9 + Math.sin(k * Math.PI) * 0.1
      scale = 1 - k * 0.4
      tilt = -k * 0.5
    } else {
      // little hops and head bobs while it sits there
      const hop = Math.max(0, Math.sin(age * 2.6)) * (Math.sin(age * 0.7) > 0.6 ? 0.05 : 0)
      py = hop
      tilt = Math.sin(age * 1.9) * 0.06
    }
    g.position.set(px, sillY + py + (SIZE / 2) * 0.92, 0.12)
    g.rotation.z = tilt
    g.scale.setScalar(scale * (hover ? 1.06 : 1))

    // change pose now and then: looks around, waves, cheers
    const want = m.leaving !== null ? 3 : age < 0.7 ? 0 : Math.floor(age / 2.8) % 3
    if (want !== pose.current) {
      pose.current = want
      material.map = textures[want]
      material.needsUpdate = true
    }
  })

  return (
    <group ref={group} visible={false}>
      <mesh
        material={material}
        onClick={(e) => {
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
      >
        <planeGeometry args={[SIZE, SIZE]} />
      </mesh>
    </group>
  )
}

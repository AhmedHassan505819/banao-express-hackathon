import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, SRGBColorSpace, type Group } from 'three'
import type { Vec3 } from '../rooms'
import { INK } from './toon'

const FONT = (px: number) => `600 ${px}px Fredoka, Nunito, ui-rounded, system-ui, sans-serif`

// Canvas text can't wait for a web font by itself, so redraw once Fredoka has arrived.
let fontReady = false
const fontLoad = document.fonts.load(FONT(112)).then(() => (fontReady = true))
function useFontReady() {
  const [ready, setReady] = useState(fontReady)
  useEffect(() => {
    if (!ready) void fontLoad.then(() => setReady(true))
  }, [ready])
  return ready
}

/** A comic-style sign drawn onto a canvas and shown as a sprite (always faces the camera). */
export function Label({ text, position, height = 0.3, hot = false }: { text: string; position: Vec3; height?: number; hot?: boolean }) {
  const ready = useFontReady()
  const { texture, aspect } = useMemo(() => {
    const scale = 4
    const font = FONT(28 * scale)
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')!
    ctx.font = font
    const pad = 18 * scale
    const w = Math.ceil(ctx.measureText(text).width + pad * 2)
    const h = 56 * scale
    c.width = w + 6 * scale
    c.height = h + 6 * scale
    ctx.font = font
    const box = (x: number, y: number, fill: string) => {
      ctx.beginPath()
      ctx.roundRect(x, y, w - 4 * scale, h - 4 * scale, 14 * scale)
      ctx.fillStyle = fill
      ctx.fill()
    }
    box(6 * scale, 6 * scale, INK) // drop shadow
    box(2 * scale, 2 * scale, '#fffaf5')
    ctx.lineWidth = 3 * scale
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.fillStyle = INK
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w / 2, h / 2 + scale)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 4
    return { texture: t, aspect: c.width / c.height }
  }, [text, ready])

  useEffect(() => () => texture.dispose(), [texture])

  const s = hot ? 1.15 : 1
  // drawn over everything, so a name never sinks into a wall or a shelf next to it
  return (
    <sprite position={position} scale={[height * aspect * s, height * s, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent toneMapped={false} depthTest={false} />
    </sprite>
  )
}

/** A painted wooden name board, as a texture (wood grain, rounded corners, two nail holes). */
function useBoardTexture(text: string) {
  const ready = useFontReady()
  return useMemo(() => {
    const k = 4
    const font = FONT(30 * k)
    const c = document.createElement('canvas')
    const ctx = c.getContext('2d')!
    ctx.font = font
    const w = Math.max(130 * k, Math.ceil(ctx.measureText(text).width + 40 * k))
    const h = 54 * k
    c.width = w
    c.height = h
    const r = 12 * k
    ctx.beginPath()
    ctx.roundRect(k, k, w - 2 * k, h - 2 * k, r)
    const g = ctx.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#f7dcb4')
    g.addColorStop(1, '#e6bb86')
    ctx.fillStyle = g
    ctx.fill()
    // grain
    ctx.save()
    ctx.clip()
    ctx.strokeStyle = 'rgba(150, 96, 52, 0.18)'
    ctx.lineWidth = 1.5 * k
    for (let i = 0; i < 7; i++) {
      const y = (h / 7) * (i + 0.5)
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(w * 0.3, y + 3 * k * Math.sin(i), w * 0.6, y - 3 * k * Math.cos(i), w, y + k * Math.sin(i * 2))
      ctx.stroke()
    }
    ctx.restore()
    ctx.lineWidth = 3 * k
    ctx.strokeStyle = INK
    ctx.stroke()
    ctx.fillStyle = INK
    for (const x of [14 * k, w - 14 * k]) {
      ctx.beginPath()
      ctx.arc(x, 13 * k, 2.6 * k, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, w / 2, h / 2 + 2 * k)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return { texture: t, aspect: w / h }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ready])
}

/**
 * A wooden sign hanging from a nail on a string (on a door). It sits flat in its parent's space,
 * so it can't poke through a wall the way a camera-facing label can. `swing` rocks it gently.
 */
export function HangingSign({ text, position, height = 0.2, maxWidth = 0.95, swing = 0 }: { text: string; position: Vec3; height?: number; maxWidth?: number; swing?: number }) {
  const { texture, aspect } = useBoardTexture(text)
  useEffect(() => () => texture.dispose(), [texture])
  const ref = useRef<Group>(null)
  const w = Math.min(maxWidth, height * aspect)
  const h = w / aspect
  const drop = 0.13 // string length from the nail to the board's top edge
  useFrame((state) => {
    if (ref.current) ref.current.rotation.z = Math.sin(state.clock.elapsedTime * 3.2) * 0.05 * swing
  })
  const half = w * 0.36
  const len = Math.hypot(half, drop)
  const ang = Math.atan2(half, drop)
  return (
    <group position={position}>
      {/* the nail */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.01]}>
        <cylinderGeometry args={[0.012, 0.012, 0.03, 10]} />
        <meshStandardMaterial color="#c9a27e" metalness={0.7} roughness={0.35} />
      </mesh>
      <group ref={ref}>
        {[-1, 1].map((sd) => (
          <mesh key={sd} position={[(sd * half) / 2, -drop / 2, 0.012]} rotation={[0, 0, sd * ang]}>
            <cylinderGeometry args={[0.004, 0.004, len, 6]} />
            <meshStandardMaterial color="#8a5a3a" roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, -drop - h / 2, 0.012]} castShadow>
          <boxGeometry args={[w, h, 0.018]} />
          <meshStandardMaterial attach="material-0" color="#c9935f" roughness={0.7} />
          <meshStandardMaterial attach="material-1" color="#c9935f" roughness={0.7} />
          <meshStandardMaterial attach="material-2" color="#c9935f" roughness={0.7} />
          <meshStandardMaterial attach="material-3" color="#c9935f" roughness={0.7} />
          <meshStandardMaterial attach="material-4" map={texture} emissiveMap={texture} emissive="#ffffff" emissiveIntensity={0.28} roughness={0.75} />
          <meshStandardMaterial attach="material-5" color="#c9935f" roughness={0.7} />
        </mesh>
      </group>
    </group>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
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
  return (
    <sprite position={position} scale={[height * aspect * s, height * s, 1]}>
      <spriteMaterial map={texture} transparent toneMapped={false} />
    </sprite>
  )
}

import { CanvasTexture, SRGBColorSpace } from 'three'
import { ambient, leafSway } from './ambient'

/**
 * What you see through the window, redrawn as the day goes on: clouds drift past, birds cross now and
 * then, and a leafy branch in the top-left corner sways with the breeze (its shadows fall in the room).
 */

const W = 340
const H = 240
const PX_PER_M = W / 1.7 // the glass is 1.7 m wide

const RES = 2 // drawn at twice the size so birds and leaves stay crisp on the glass
const canvas = document.createElement('canvas')
canvas.width = W * RES
canvas.height = H * RES
const g = canvas.getContext('2d')!
export const windowTexture = new CanvasTexture(canvas)
windowTexture.colorSpace = SRGBColorSpace

// the hills never move, so they are drawn once
const land = document.createElement('canvas')
land.width = W * RES
land.height = H * RES
{
  const l = land.getContext('2d')!
  l.scale(RES, RES)
  const hill = (base: number, amp: number, freq: number, phase: number, color: string) => {
    l.fillStyle = color
    l.beginPath()
    l.moveTo(0, H)
    for (let x = 0; x <= W; x += 4) l.lineTo(x, base - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.3 + phase * 2) * amp * 0.35)
    l.lineTo(W, H)
    l.fill()
  }
  hill(H * 0.8, 10, 0.012, 1.2, '#b9dccf')
  hill(H * 0.88, 12, 0.018, 4.0, '#97cc9f')
  // a row of round little trees on the near hill
  for (let i = 0; i < 9; i++) {
    const x = 18 + i * 38 + Math.sin(i * 7.1) * 10
    const y = H * 0.88 - Math.sin(x * 0.018 + 4) * 12 - 6
    l.fillStyle = '#6fb57d'
    l.beginPath()
    l.arc(x, y - 6, 9 + (i % 3) * 2, 0, Math.PI * 2)
    l.fill()
    l.fillStyle = '#5a9f68'
    l.beginPath()
    l.arc(x + 3, y - 3, 6, 0, Math.PI * 2)
    l.fill()
  }
}

const CLOUDS = [
  { x: 30, y: 52, s: 17, v: 3.2 },
  { x: 190, y: 92, s: 13, v: 2.1 },
  { x: 290, y: 38, s: 21, v: 4.0 },
  { x: 120, y: 130, s: 10, v: 1.5 },
]

// leaf clusters on the branch, relative to the branch tip (pixels)
const LEAVES = Array.from({ length: 22 }, (_, i) => ({
  x: 8 + ((i * 37) % 96) + Math.sin(i * 3.3) * 8,
  y: 6 + ((i * 23) % 62) + Math.cos(i * 2.1) * 6,
  r: 9 + (i % 4) * 2.5,
  a: i * 0.9,
  c: i % 3 === 0 ? '#4f9c5c' : i % 3 === 1 ? '#6cbf75' : '#86d08a',
}))

function cloud(x: number, y: number, s: number) {
  g.beginPath()
  for (const [dx, dy, r] of [[0, 0, 1], [0.85, -0.35, 1.25], [1.8, 0, 0.95], [0.9, 0.25, 0.9]]) {
    g.moveTo(x + dx * s + r * s, y + dy * s)
    g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
  }
  g.fill()
}

const INK_BIRD = '58, 42, 74'

/**
 * One bird seen side-on: round body, head and beak, a forked tail and two wings. It flaps for a few
 * beats, then glides with its wings held out, rising on the beats and sinking a little in the glide.
 */
function bird(x: number, y: number, s: number, dir: number, t: number, phase: number, alpha: number) {
  const cycle = 1.7
  const c = (t + phase) % cycle
  const flapping = c < 1.0
  const wing = flapping ? Math.sin((c / 1.0) * Math.PI * 2 * 3) : 0.22 + Math.sin(t * 2 + phase) * 0.04
  const by = y - (flapping ? Math.max(0, wing) * s * 0.08 : -((c - 1.0) / (cycle - 1.0)) * s * 0.12)
  g.save()
  g.translate(x, by)
  g.scale(dir, 1) // draw facing right, mirror for birds flying left
  g.rotate(flapping ? -0.06 : 0.04)
  const fill = (a: number) => `rgba(${INK_BIRD}, ${a})`

  // far wing (behind the body), a touch lighter and a beat behind
  const farWing = flapping ? Math.sin((c / 1.0) * Math.PI * 2 * 3 - 0.5) : wing
  wingShape(s, farWing * 0.85, -0.05)
  g.fillStyle = fill(alpha * 0.55)
  g.fill()

  // tail
  g.beginPath()
  g.moveTo(-s * 0.42, -s * 0.02)
  g.lineTo(-s * 0.85, -s * 0.16)
  g.lineTo(-s * 0.74, -s * 0.02)
  g.lineTo(-s * 0.86, s * 0.1)
  g.closePath()
  g.fillStyle = fill(alpha)
  g.fill()
  // body and head
  g.beginPath()
  g.ellipse(0, 0, s * 0.5, s * 0.2, -0.05, 0, Math.PI * 2)
  g.moveTo(s * 0.62, -s * 0.07)
  g.arc(s * 0.47, -s * 0.07, s * 0.16, 0, Math.PI * 2)
  g.fill()
  // beak
  g.beginPath()
  g.moveTo(s * 0.6, -s * 0.11)
  g.lineTo(s * 0.8, -s * 0.05)
  g.lineTo(s * 0.6, -s * 0.01)
  g.fill()

  // near wing over the body
  wingShape(s, wing, 0)
  g.fillStyle = fill(alpha)
  g.fill()
  g.restore()
}

/** A wing from the shoulder: `lift` 1 = straight up, -1 = right down, 0 = held level. */
function wingShape(s: number, lift: number, dy: number) {
  const sx = s * 0.12
  const sy = -s * 0.08 + dy * s
  const tipX = -s * 0.32
  const tipY = sy - lift * s * 0.95
  g.beginPath()
  g.moveTo(sx + s * 0.16, sy)
  g.quadraticCurveTo(sx + s * 0.1, sy - lift * s * 0.62 - s * 0.08, tipX, tipY)
  g.quadraticCurveTo(sx - s * 0.12, sy - lift * s * 0.35 + s * 0.05, sx - s * 0.22, sy + s * 0.04)
  g.closePath()
}

export function drawWindowView() {
  const { time: t, breeze, sun, birds } = ambient
  g.setTransform(RES, 0, 0, RES, 0, 0)

  const sky = g.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#78bff9')
  sky.addColorStop(0.65, '#cbe8ff')
  sky.addColorStop(1, '#fff2d6')
  g.fillStyle = sky
  g.fillRect(0, 0, W, H)

  // warm glow from the sun, high up beyond the top-left
  const glow = g.createRadialGradient(-20, -30, 10, -20, -30, 220)
  glow.addColorStop(0, `rgba(255, 240, 200, ${0.85 * sun})`)
  glow.addColorStop(1, 'rgba(255, 240, 200, 0)')
  g.fillStyle = glow
  g.fillRect(0, 0, W, H)

  g.fillStyle = 'rgba(255, 255, 255, 0.95)'
  for (const c of CLOUDS) {
    const span = W + c.s * 6
    const x = ((c.x + t * c.v * (0.7 + breeze * 0.6)) % span) - c.s * 3
    cloud(x, c.y, c.s)
  }

  g.drawImage(land, 0, 0, W, H)

  // birds crossing the sky: smaller and fainter ones are further away
  for (const b of birds) bird(b.x * W, b.y * H, 11 * b.size, Math.sign(b.vx) || 1, t, b.phase, 0.55 + 0.4 * Math.min(1, b.size))

  // the branch, swaying with the breeze
  const [sx, sy] = leafSway(t, breeze)
  const ox = sx * PX_PER_M
  const oy = -sy * PX_PER_M
  g.strokeStyle = '#7a5a43'
  g.lineWidth = 6
  g.beginPath()
  g.moveTo(-6, -4)
  g.quadraticCurveTo(40 + ox * 0.5, 20 + oy * 0.5, 96 + ox, 44 + oy)
  g.stroke()
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(40 + ox * 0.5, 22 + oy * 0.5)
  g.quadraticCurveTo(52 + ox * 0.7, 52 + oy * 0.7, 60 + ox * 0.8, 74 + oy * 0.8)
  g.stroke()
  for (const l of LEAVES) {
    const k = 0.5 + l.x / 200 // leaves further along the branch move more
    g.fillStyle = l.c
    g.beginPath()
    g.ellipse(l.x - 4 + ox * k, l.y - 4 + oy * k, l.r, l.r * 0.62, l.a + Math.sin(t * 2 + l.a) * 0.15 * (0.3 + breeze), 0, Math.PI * 2)
    g.fill()
  }

  // a cloud over the sun dims the whole view a little
  if (sun < 0.99) {
    g.fillStyle = `rgba(70, 80, 110, ${(1 - sun) * 0.35})`
    g.fillRect(0, 0, W, H)
  }
  windowTexture.needsUpdate = true
}

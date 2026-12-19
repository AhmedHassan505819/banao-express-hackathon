import { CanvasTexture, SRGBColorSpace } from 'three'
import { ambient, leafSway } from './ambient'

/**
 * What you see through the window, redrawn as the day goes on: clouds drift past, birds cross now and
 * then, and a leafy branch in the top-left corner sways with the breeze (its shadows fall in the room).
 */

const W = 340
const H = 240
const PX_PER_M = W / 1.7 // the glass is 1.7 m wide

const canvas = document.createElement('canvas')
canvas.width = W
canvas.height = H
const g = canvas.getContext('2d')!
export const windowTexture = new CanvasTexture(canvas)
windowTexture.colorSpace = SRGBColorSpace

// the hills never move, so they are drawn once
const land = document.createElement('canvas')
land.width = W
land.height = H
{
  const l = land.getContext('2d')!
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

export function drawWindowView() {
  const { time: t, breeze, sun, birds } = ambient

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

  g.drawImage(land, 0, 0)

  // birds: little flapping "v"s
  g.strokeStyle = '#3a2a4a'
  g.lineWidth = 1.6
  g.lineCap = 'round'
  for (const b of birds) {
    const x = b.x * W
    const y = b.y * H
    const s = 5 * b.size
    const flap = Math.sin(t * 11 + b.phase) * s * 0.7
    g.beginPath()
    g.moveTo(x - s, y - flap)
    g.quadraticCurveTo(x - s * 0.4, y - s * 0.2, x, y)
    g.quadraticCurveTo(x + s * 0.4, y - s * 0.2, x + s, y - flap)
    g.stroke()
  }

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

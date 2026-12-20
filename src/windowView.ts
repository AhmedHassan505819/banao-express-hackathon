import { CanvasTexture, SRGBColorSpace } from 'three'
import { ambient, leafSway } from './ambient'
import { sky } from './sky'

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

// The hills never move, so each look of them is drawn once: by day and by night, bare and snowed on.
interface LandColors {
  far: string
  near: string
  tree: string
  treeDark: string
  cap?: string
}
function landLayer(c: LandColors) {
  const cv = document.createElement('canvas')
  cv.width = W * RES
  cv.height = H * RES
  const l = cv.getContext('2d')!
  l.scale(RES, RES)
  const hill = (base: number, amp: number, freq: number, phase: number, color: string) => {
    l.fillStyle = color
    l.beginPath()
    l.moveTo(0, H)
    for (let x = 0; x <= W; x += 4) l.lineTo(x, base - Math.sin(x * freq + phase) * amp - Math.sin(x * freq * 2.3 + phase * 2) * amp * 0.35)
    l.lineTo(W, H)
    l.fill()
  }
  hill(H * 0.8, 10, 0.012, 1.2, c.far)
  hill(H * 0.88, 12, 0.018, 4.0, c.near)
  // a row of round little trees on the near hill
  for (let i = 0; i < 9; i++) {
    const x = 18 + i * 38 + Math.sin(i * 7.1) * 10
    const y = H * 0.88 - Math.sin(x * 0.018 + 4) * 12 - 6
    const r = 9 + (i % 3) * 2
    l.fillStyle = c.tree
    l.beginPath()
    l.arc(x, y - 6, r, 0, Math.PI * 2)
    l.fill()
    l.fillStyle = c.treeDark
    l.beginPath()
    l.arc(x + 3, y - 3, 6, 0, Math.PI * 2)
    l.fill()
    if (c.cap) {
      // snow settled on the top of the tree
      l.fillStyle = c.cap
      l.beginPath()
      l.ellipse(x - 1, y - 6 - r * 0.55, r * 0.82, r * 0.42, 0, Math.PI, Math.PI * 2)
      l.fill()
    }
  }
  return cv
}
const LAND = {
  day: landLayer({ far: '#b9dccf', near: '#97cc9f', tree: '#6fb57d', treeDark: '#5a9f68' }),
  night: landLayer({ far: '#33456a', near: '#2a405a', tree: '#203646', treeDark: '#1a2d3b' }),
  snow: landLayer({ far: '#e9eef8', near: '#f6f8fc', tree: '#6a9c84', treeDark: '#5a8a74', cap: '#fbfdff' }),
  snowNight: landLayer({ far: '#6c78a3', near: '#7d89b4', tree: '#2c4355', treeDark: '#243849', cap: '#a8b4dc' }),
}

type RGB = [number, number, number]
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: RGB, alpha = 1) => `rgba(${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}, ${alpha})`

// sky gradients, top to bottom
const SKY = {
  day: ['#78bff9', '#cbe8ff', '#fff2d6'].map(hex),
  golden: ['#6d8fd8', '#f5b39c', '#ffd49a'].map(hex),
  night: ['#0c1230', '#1d2853', '#363e6c'].map(hex),
  grey: ['#8794a6', '#a7b0bd', '#c6cbd3'].map(hex),
  greyNight: ['#181d2e', '#252c40', '#323849'].map(hex),
}

const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: (Math.sin(i * 91.7) * 0.5 + 0.5) * W,
  y: (Math.sin(i * 47.3 + 1) * 0.5 + 0.5) * H * 0.62,
  r: 0.45 + ((i * 7) % 10) / 10,
  ph: i * 1.7,
}))
const FIREFLIES = Array.from({ length: 16 }, (_, i) => ({ x: (i * 53) % W, y: H * (0.74 + ((i * 13) % 20) / 100), ph: i * 2.3 }))
const FLAKES = Array.from({ length: 150 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 1.9, v: 9 + Math.random() * 16, ph: Math.random() * 6.3 }))
const DROPS = Array.from({ length: 110 }, () => ({ x: Math.random() * W, y: Math.random() * H, len: 7 + Math.random() * 9, v: 210 + Math.random() * 120 }))
const BEADS = Array.from({ length: 28 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 1.2 + Math.random() * 2.4, slide: Math.random() < 0.35 ? 4 + Math.random() * 10 : 0 }))
let last = 0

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
  const { day, golden, night, rain, snow, overcast } = sky
  const dt = Math.min(0.1, Math.max(0, t - last))
  last = t
  g.setTransform(RES, 0, 0, RES, 0, 0)

  // the sky: blue by day, peach at golden hour, deep blue at night, grey under cloud
  const greyness = Math.min(1, overcast * 1.1)
  const stops = [0, 0.65, 1].map((_, i) => {
    let c = mix(SKY.day[i], SKY.golden[i], golden)
    c = mix(c, SKY.night[i], night)
    return mix(c, mix(SKY.grey[i], SKY.greyNight[i], night), greyness)
  })
  const gradient = g.createLinearGradient(0, 0, 0, H)
  gradient.addColorStop(0, css(stops[0]))
  gradient.addColorStop(0.65, css(stops[1]))
  gradient.addColorStop(1, css(stops[2]))
  g.fillStyle = gradient
  g.fillRect(0, 0, W, H)

  // stars and the moon come out after dark (behind any cloud)
  const clear = 1 - overcast * 0.9
  if (night > 0.05) {
    for (const st of STARS) {
      const a = night * clear * (0.45 + 0.55 * Math.abs(Math.sin(t * (0.6 + (st.ph % 1)) + st.ph)))
      g.fillStyle = `rgba(255, 250, 235, ${a})`
      g.beginPath()
      g.arc(st.x, st.y, st.r, 0, Math.PI * 2)
      g.fill()
    }
    const mx = W - 64
    const my = 44
    const halo = g.createRadialGradient(mx, my, 6, mx, my, 70)
    halo.addColorStop(0, `rgba(210, 222, 255, ${0.4 * night * (0.4 + 0.6 * clear)})`)
    halo.addColorStop(1, 'rgba(210, 222, 255, 0)')
    g.fillStyle = halo
    g.fillRect(0, 0, W, H)
    g.fillStyle = `rgba(253, 248, 230, ${night * (0.35 + 0.65 * clear)})`
    g.beginPath()
    g.arc(mx, my, 12, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = `rgba(215, 208, 190, ${0.45 * night * clear})`
    for (const [dx, dy, r] of [[-4, -3, 2.6], [3, 2, 2], [-1, 5, 1.4]]) {
      g.beginPath()
      g.arc(mx + dx, my + dy, r, 0, Math.PI * 2)
      g.fill()
    }
  }

  // warm glow from the sun: high beyond the top-left by day, low and orange near the hills at golden hour
  const high = day * (1 - golden) * (1 - overcast * 0.8)
  if (high > 0.01) {
    const glow = g.createRadialGradient(-20, -30, 10, -20, -30, 220)
    glow.addColorStop(0, `rgba(255, 240, 200, ${0.85 * sun * high})`)
    glow.addColorStop(1, 'rgba(255, 240, 200, 0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
  }
  const low = golden * (1 - overcast * 0.7)
  if (low > 0.01) {
    const glow = g.createRadialGradient(46, H * 0.7, 4, 46, H * 0.7, 190)
    glow.addColorStop(0, `rgba(255, 214, 150, ${0.95 * low})`)
    glow.addColorStop(0.25, `rgba(255, 160, 110, ${0.45 * low})`)
    glow.addColorStop(1, 'rgba(255, 150, 110, 0)')
    g.fillStyle = glow
    g.fillRect(0, 0, W, H)
    g.fillStyle = `rgba(255, 236, 190, ${low * (1 - night)})`
    g.beginPath()
    g.arc(46, H * 0.72, 13, 0, Math.PI * 2)
    g.fill()
  }

  // clouds: white by day, pink at golden hour, slate at night; heavier and greyer in bad weather
  const cloudCol = mix(mix(hex('#ffffff'), hex('#ffd9cc'), golden), hex('#424b75'), night)
  g.fillStyle = css(mix(cloudCol, mix(hex('#d5dbe4'), hex('#3a4158'), night), overcast * 0.7), 0.95)
  for (const c of CLOUDS) {
    const span = W + c.s * 6
    const x = ((c.x + t * c.v * (0.7 + breeze * 0.6)) % span) - c.s * 3
    cloud(x, c.y, c.s)
  }
  if (overcast > 0.02) {
    g.fillStyle = css(mix(hex('#bcc4cf'), hex('#2b3146'), night), overcast * 0.9)
    for (let i = 0; i < 6; i++) {
      const s = 26 + (i % 3) * 8
      const span = W + s * 6
      cloud(((i * 83 + t * (1.2 + i * 0.3)) % span) - s * 3, 10 + (i % 3) * 22, s)
    }
  }

  // the hills, blended between their day, night and snowy looks
  g.drawImage(LAND.day, 0, 0, W, H)
  const layer = (img: HTMLCanvasElement, a: number) => {
    if (a < 0.01) return
    g.globalAlpha = Math.min(1, a)
    g.drawImage(img, 0, 0, W, H)
    g.globalAlpha = 1
  }
  layer(LAND.snow, snow)
  layer(LAND.night, night * (1 - snow))
  layer(LAND.snowNight, night * snow)
  if (golden > 0.01) {
    g.fillStyle = `rgba(255, 150, 90, ${0.16 * golden})`
    g.fillRect(0, H * 0.55, W, H * 0.45)
  }

  // fireflies over the grass on a clear, warm night
  const flies = night * (1 - rain) * (1 - snow)
  if (flies > 0.05) {
    for (const f of FIREFLIES) {
      const x = (f.x + Math.sin(t * 0.3 + f.ph) * 14 + W) % W
      const y = f.y + Math.sin(t * 0.5 + f.ph * 2) * 6
      const a = flies * Math.max(0, Math.sin(t * 1.3 + f.ph)) ** 2
      const glow = g.createRadialGradient(x, y, 0, x, y, 6)
      glow.addColorStop(0, `rgba(230, 255, 150, ${a})`)
      glow.addColorStop(1, 'rgba(230, 255, 150, 0)')
      g.fillStyle = glow
      g.fillRect(x - 6, y - 6, 12, 12)
    }
  }

  // birds crossing the sky: smaller and fainter ones are further away
  for (const b of birds) bird(b.x * W, b.y * H, 11 * b.size, Math.sign(b.vx) || 1, t, b.phase, 0.55 + 0.4 * Math.min(1, b.size))

  // falling snow, drifting with the breeze; bigger, nearer flakes fall faster
  if (snow > 0.02) {
    g.fillStyle = css(mix(hex('#ffffff'), hex('#dfe5ff'), night), 0.9 * snow)
    for (const f of FLAKES) {
      f.y += f.v * (0.5 + f.r * 0.3) * dt
      f.x += (Math.sin(t * 0.8 + f.ph) * 6 + (breeze - 0.3) * 14) * dt
      if (f.y > H + 3) {
        f.y = -3
        f.x = Math.random() * W
      }
      f.x = (f.x + W) % W
      g.beginPath()
      g.arc(f.x, f.y, f.r, 0, Math.PI * 2)
      g.fill()
    }
  }

  // the branch, swaying with the breeze (darker at night, snow on its leaves)
  const [sx, sy] = leafSway(t, breeze)
  const ox = sx * PX_PER_M
  const oy = -sy * PX_PER_M
  g.strokeStyle = css(mix(hex('#7a5a43'), hex('#2e2634'), night * 0.85))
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
  const capCol = css(mix(hex('#ffffff'), hex('#aab5dc'), night), snow)
  for (const l of LEAVES) {
    const k = 0.5 + l.x / 200 // leaves further along the branch move more
    const x = l.x - 4 + ox * k
    const y = l.y - 4 + oy * k
    const turn = l.a + Math.sin(t * 2 + l.a) * 0.15 * (0.3 + breeze)
    g.fillStyle = css(mix(hex(l.c), hex('#1d3438'), night * 0.8))
    g.beginPath()
    g.ellipse(x, y, l.r, l.r * 0.62, turn, 0, Math.PI * 2)
    g.fill()
    if (snow > 0.02) {
      g.fillStyle = capCol
      g.beginPath()
      g.ellipse(x, y - l.r * 0.3, l.r * 0.78, l.r * 0.3, 0, Math.PI, Math.PI * 2)
      g.fill()
    }
  }

  // rain: streaks slanting with the wind, and beads of water on the glass, some running down
  if (rain > 0.02) {
    // the whole view is greyer and dimmer behind the rain
    g.fillStyle = `rgba(55, 65, 85, ${0.2 * rain})`
    g.fillRect(0, 0, W, H)
    g.strokeStyle = css(mix(hex('#eef3fa'), hex('#9aa8cf'), night), 0.6 * rain)
    g.lineWidth = 1.3
    g.beginPath()
    const slant = 0.12 + breeze * 0.25
    for (const d of DROPS) {
      d.y += d.v * dt
      d.x += d.v * slant * dt
      if (d.y > H + d.len) {
        d.y = -d.len
        d.x = Math.random() * (W + 40) - 40
      }
      g.moveTo(d.x, d.y)
      g.lineTo(d.x - d.len * slant, d.y - d.len)
    }
    g.stroke()
    for (const b of BEADS) {
      if (b.slide) {
        b.y += b.slide * dt
        if (b.y > H + 4) {
          b.y = -4
          b.x = Math.random() * W
        }
      }
      g.fillStyle = `rgba(255, 255, 255, ${0.22 * rain})`
      g.beginPath()
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = `rgba(40, 50, 75, ${0.35 * rain})`
      g.stroke()
      g.fillStyle = `rgba(255, 255, 255, ${0.5 * rain})`
      g.beginPath()
      g.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.3, 0, Math.PI * 2)
      g.fill()
    }
  }

  // a cloud over the sun dims the whole view a little
  if (sun < 0.99 && day > 0.05) {
    g.fillStyle = `rgba(70, 80, 110, ${(1 - sun) * 0.35 * day})`
    g.fillRect(0, 0, W, H)
  }
  windowTexture.needsUpdate = true
}

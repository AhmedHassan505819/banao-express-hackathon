import { CanvasTexture, Color, RepeatWrapping, SRGBColorSpace } from 'three'

/** Small procedural textures, drawn once on a canvas and cached. No image downloads needed. */

const cache = new Map<string, CanvasTexture>()

function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = true) {
  const hit = cache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!, w, h)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  cache.set(key, t)
  return t
}

const shade = (hex: string, amount: number) => {
  const c = new Color(hex)
  return `#${(amount < 0 ? c.lerp(new Color('#2a1a10'), -amount) : c.lerp(new Color('#ffffff'), amount)).getHexString()}`
}

// a seeded random so the floor looks the same on every visit
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** Wooden floorboards; one tile covers 2 x 2 metres. */
export function floorTexture(base: string) {
  return make(`floor${base}`, 1024, 1024, (g, w, h) => {
    const r = rng(7)
    const rows = 10 // 20 cm boards
    const bh = h / rows
    for (let i = 0; i < rows; i++) {
      let x = -r() * 300
      while (x < w) {
        const len = 260 + r() * 380
        g.fillStyle = shade(base, (r() - 0.5) * 0.16)
        g.fillRect(x, i * bh, len, bh)
        // grain
        g.globalAlpha = 0.09
        g.strokeStyle = shade(base, -0.5)
        g.lineWidth = 1.5
        for (let k = 0; k < 5; k++) {
          const y = i * bh + 8 + r() * (bh - 16)
          g.beginPath()
          g.moveTo(x, y)
          for (let s = 0; s <= len; s += 40) g.lineTo(x + s, y + Math.sin(s / 70 + k) * 2.5)
          g.stroke()
        }
        g.globalAlpha = 1
        g.fillStyle = shade(base, -0.45)
        g.fillRect(x, i * bh, 2, bh) // end joint
        x += len
      }
      g.fillStyle = shade(base, -0.4)
      g.fillRect(0, i * bh, w, 2) // seam between rows
    }
  })
}

/** Wallpaper pattern; one tile covers 1 x 1 metre. */
export function wallpaperTexture(base: string, accent: string, pattern: 'dots' | 'stripes' | 'diamonds' | 'gingham') {
  return make(`wall${base}${accent}${pattern}`, 512, 512, (g, w, h) => {
    g.fillStyle = base
    g.fillRect(0, 0, w, h)
    g.fillStyle = shade(accent, 0.55)
    g.globalAlpha = 0.55
    if (pattern === 'stripes') {
      for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 22, h)
    } else if (pattern === 'gingham') {
      g.globalAlpha = 0.3
      for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 32, h)
      for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 32)
    } else if (pattern === 'dots') {
      for (let y = 0; y < h; y += 64)
        for (let x = (y / 64) % 2 ? 32 : 0; x < w + 32; x += 64) {
          g.beginPath()
          g.arc(x, y + 32, 6, 0, Math.PI * 2)
          g.fill()
        }
    } else {
      g.lineWidth = 3
      g.strokeStyle = shade(accent, 0.4)
      for (let y = -64; y < h + 64; y += 64)
        for (let x = 0; x < w + 64; x += 64) {
          g.beginPath()
          g.moveTo(x, y)
          g.lineTo(x + 32, y + 32)
          g.lineTo(x, y + 64)
          g.lineTo(x - 32, y + 32)
          g.closePath()
          g.stroke()
        }
    }
    g.globalAlpha = 1
  })
}

/** Painted wooden wainscoting (vertical tongue-and-groove boards); one tile is 1 m wide. */
export function panelTexture(base: string) {
  return make(`panel${base}`, 512, 256, (g, w, h) => {
    g.fillStyle = base
    g.fillRect(0, 0, w, h)
    for (let x = 0; x < w; x += 64) {
      g.fillStyle = shade(base, -0.12)
      g.fillRect(x, 0, 3, h)
      g.fillStyle = shade(base, 0.4)
      g.fillRect(x + 3, 0, 2, h)
    }
  })
}

export function rugTexture(accent: string) {
  return make(`rug${accent}`, 1024, 1024, (g, w) => {
    const c = w / 2
    const rings = [accent, '#fffaf5', shade(accent, 0.35), '#fffaf5', shade(accent, -0.08), shade(accent, 0.5)]
    rings.forEach((col, i) => {
      g.beginPath()
      g.arc(c, c, c - i * 70, 0, Math.PI * 2)
      g.fillStyle = col
      g.fill()
    })
    // woven texture
    g.globalAlpha = 0.06
    g.fillStyle = '#000'
    for (let y = 0; y < w; y += 4) g.fillRect(0, y, w, 1)
    g.globalAlpha = 1
  }, false)
}

export function skyTexture() {
  return make('sky', 256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h)
    gr.addColorStop(0, '#7fc4ff')
    gr.addColorStop(0.7, '#cfeaff')
    gr.addColorStop(1, '#fff4dc')
    g.fillStyle = gr
    g.fillRect(0, 0, w, h)
    g.fillStyle = '#ffffff'
    const cloud = (x: number, y: number, s: number) =>
      [[0, 0, 1], [0.8, -0.3, 1.2], [1.7, 0, 0.9]].forEach(([dx, dy, r]) => {
        g.beginPath()
        g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2)
        g.fill()
      })
    cloud(40, 90, 18)
    cloud(160, 150, 14)
  }, false)
}

export function curtainTexture(color: string) {
  return make(`curtain${color}`, 256, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0)
    for (let i = 0; i <= 8; i++) gr.addColorStop(i / 8, i % 2 ? shade(color, -0.12) : shade(color, 0.15))
    g.fillStyle = gr
    g.fillRect(0, 0, w, h)
  }, false)
}

/** Soft, window-shaped patch of sunlight for the floor. */
export function sunPatchTexture() {
  return make('sunpatch', 256, 256, (g, w, h) => {
    g.filter = 'blur(6px)'
    g.fillStyle = '#ffffff'
    const pad = 20
    const gap = 10
    const pw = (w - pad * 2 - gap) / 2
    const ph = (h - pad * 2 - gap) / 2
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.fillRect(pad + i * (pw + gap), pad + j * (ph + gap), pw, ph)
  }, false)
}

import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from 'three'
import { keepsakeUrl, shapeOf, type Thing, type ThingShape } from '../../../memories'
import { photoUrl } from '../../../photos'

/**
 * Everything a thing looks like inside the box is drawn here from its own media: the photo decides
 * the polaroid's proportions, the video's poster fills the film strip, the caption is handwritten on
 * labels and notes, and keepsake cut-outs get a die-cut sticker edge.
 */

// ------------------------------------------------------------------ small helpers

export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic 0..1 from a string and an index. */
export const rnd = (s: string, i = 0) => (hash(`${s}:${i}`) % 100000) / 100000

export function hsl(h: number, s: number, l: number) {
  s /= 100
  l /= 100
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`
}

/** A soft pastel picked from a string, for labels and paper. */
export const pastelOf = (s: string) => hsl(hash(s) % 360, 72, 84)

const PAPERS = ['#fff4c4', '#ffe0e9', '#dcefff', '#e3f6d9', '#ece3ff', '#fff0dd']
export const paperOf = (id: string) => PAPERS[hash(id) % PAPERS.length]

/** Mix a hex colour toward white (amt 0..1). */
export function lighten(hex: string, amt: number) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * amt))
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
export function mix(a: string, b: string, amt: number) {
  const pa = parseInt(a.replace('#', '').slice(0, 6), 16)
  const pb = parseInt(b.replace('#', '').slice(0, 6), 16)
  const ch = [16, 8, 0].map((sh) => Math.round(((pa >> sh) & 255) * (1 - amt) + ((pb >> sh) & 255) * amt))
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
export function darken(hex: string, amt: number) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - amt)))
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

let fonts: Promise<void> | null = null
export const fontsReady = () =>
  (fonts ??= Promise.all([document.fonts.load('500 40px Caveat'), document.fonts.load('700 40px Caveat')])
    .then(() => undefined)
    .catch(() => undefined))

const HAND = "'Caveat', 'Bradley Hand', cursive"

export function loadImage(url: string) {
  return new Promise<HTMLImageElement>((ok, fail) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => ok(img)
    img.onerror = () => fail(new Error('image'))
    img.src = url
  })
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.round(w)
  c.height = Math.round(h)
  return [c, c.getContext('2d')!] as const
}

function texture(c: HTMLCanvasElement) {
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Draw an image cover-cropped into a rectangle. */
function cover(g: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, x: number, y: number, w: number, h: number) {
  const s = Math.max(w / img.width, h / img.height)
  const sw = w / s
  const sh = h / s
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

function wrap(g: CanvasRenderingContext2D, text: string, maxW: number) {
  const lines: string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/)) {
      if (!word) continue
      const next = line ? `${line} ${word}` : word
      if (g.measureText(next).width > maxW && line) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  return lines
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s)

/** Paper grain: faint speckles so flat colours read as card. */
function grain(g: CanvasRenderingContext2D, w: number, h: number, seed: string, alpha = 0.05, n = 900) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = rnd(seed, i * 3) > 0.5 ? `rgba(80,60,40,${alpha})` : `rgba(255,255,255,${alpha * 1.6})`
    g.fillRect(rnd(seed, i * 3 + 1) * w, rnd(seed, i * 3 + 2) * h, 1.6, 1.6)
  }
}

/** A strip of washi tape: soft colour, torn ends, a little see-through. */
function tape(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number, angle: number, color: string) {
  g.save()
  g.translate(cx, cy)
  g.rotate(angle)
  g.globalAlpha = 0.82
  g.fillStyle = color
  g.beginPath()
  const teeth = 7
  g.moveTo(-w / 2, -h / 2)
  g.lineTo(w / 2, -h / 2)
  for (let i = 1; i <= teeth; i++) g.lineTo(w / 2 + (i % 2 ? -h * 0.08 : 0), -h / 2 + (h * i) / teeth)
  g.lineTo(-w / 2, h / 2)
  for (let i = teeth - 1; i >= 0; i--) g.lineTo(-w / 2 + (i % 2 ? h * 0.08 : 0), -h / 2 + (h * i) / teeth)
  g.closePath()
  g.fill()
  g.globalAlpha = 0.18
  g.strokeStyle = '#ffffff'
  g.lineWidth = h * 0.12
  for (let x = -w / 2 + h * 0.3; x < w / 2; x += h * 0.55) {
    g.beginPath()
    g.moveTo(x, -h / 2)
    g.lineTo(x + h * 0.35, h / 2)
    g.stroke()
  }
  g.restore()
}

// ------------------------------------------------------------------ looks

export interface Look {
  shape: ThingShape
  /** width (x), thickness (y), depth (z), metres */
  size: [number, number, number]
  top: Texture
  /** Back face: a texture (stickers) or a flat colour. */
  back: Texture | string
  edge: string
  density: number
  /** Cut to the image's alpha (stickers). */
  cutout?: boolean
  rough: number
}

/** A stable key for everything that changes how a thing is drawn. */
export const lookKey = (t: Thing) => `${t.id}|${t.text}|${t.photo ?? ''}|${t.video ?? ''}|${t.audio ?? ''}|${t.sticker ?? ''}|${t.tint ?? ''}`

export async function buildLook(t: Thing): Promise<Look> {
  await fontsReady()
  const shape = shapeOf(t)
  if (shape === 'polaroid') return polaroid(t)
  if (shape === 'film') return film(t)
  if (shape === 'cassette') return cassette(t)
  if (shape === 'sticker') return sticker(t)
  return note(t)
}

async function photoOf(id?: string) {
  if (!id) return null
  try {
    const url = await photoUrl(id)
    return url ? await loadImage(url) : null
  } catch {
    return null
  }
}

async function polaroid(t: Thing): Promise<Look> {
  const img = await photoOf(t.photo)
  const aspect = img ? Math.min(1.5, Math.max(0.66, img.width / img.height)) : 1
  const winW = 0.09 * Math.sqrt(aspect)
  const winH = 0.09 / Math.sqrt(aspect)
  const side = 0.0065
  const bottom = 0.025
  const W = winW + side * 2
  const D = winH + side + bottom
  const S = 560 / W // px per metre
  const [c, g] = canvas(W * S, D * S)
  g.fillStyle = '#fbf8f2'
  g.fillRect(0, 0, c.width, c.height)
  grain(g, c.width, c.height, t.id, 0.035, 700)
  const wx = side * S
  const wy = side * S
  g.fillStyle = '#2b2431'
  g.fillRect(wx, wy, winW * S, winH * S)
  if (img) cover(g, img, wx, wy, winW * S, winH * S)
  // a faint inner shadow and gloss so it reads as a print
  const gl = g.createLinearGradient(wx, wy, wx + winW * S, wy + winH * S)
  gl.addColorStop(0, 'rgba(255,255,255,0.14)')
  gl.addColorStop(0.45, 'rgba(255,255,255,0)')
  gl.addColorStop(1, 'rgba(0,0,0,0.08)')
  g.fillStyle = gl
  g.fillRect(wx, wy, winW * S, winH * S)
  g.strokeStyle = 'rgba(40,30,50,0.25)'
  g.lineWidth = 2
  g.strokeRect(wx, wy, winW * S, winH * S)
  // caption in the bottom strip
  if (t.text.trim()) {
    const fs = bottom * S * 0.5
    g.font = `500 ${fs}px ${HAND}`
    g.fillStyle = '#3a2a4a'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let cap = clip(t.text.trim().split('\n')[0], 40)
    while (g.measureText(cap).width > winW * S * 0.98 && cap.length > 6) cap = `${cap.slice(0, -2).trimEnd()}…`
    g.save()
    g.translate(c.width / 2, (side + winH + bottom * 0.5) * S)
    g.rotate((rnd(t.id, 1) - 0.5) * 0.04)
    g.fillText(cap, 0, 0)
    g.restore()
  }
  tape(g, c.width * (0.3 + rnd(t.id, 2) * 0.4), side * S * 0.9, W * S * 0.36, side * S * 2.4, (rnd(t.id, 3) - 0.5) * 0.35, t.tint ?? pastelOf(t.id))
  return { shape: 'polaroid', size: [W, 0.005, D], top: texture(c), back: '#ece6dc', edge: '#f4efe7', density: 700, rough: 0.6 }
}

async function film(t: Thing): Promise<Look> {
  const img = await photoOf(t.photo)
  const W = 0.15
  const D = 0.062
  const S = 640 / W
  const [c, g] = canvas(W * S, D * S)
  const base = '#2a2230'
  g.fillStyle = base
  g.fillRect(0, 0, c.width, c.height)
  const band = c.height * 0.17
  // sprocket holes
  g.fillStyle = '#f6efe6'
  const hw = c.width / 26
  for (let x = hw * 0.4; x < c.width; x += hw * 1.6) {
    for (const y of [band * 0.28, c.height - band * 0.72]) {
      g.beginPath()
      g.roundRect(x, y, hw * 0.75, band * 0.44, 3)
      g.fill()
    }
  }
  // three frames: the poster in the middle, ghosts either side
  const fh = c.height - band * 2
  const fw = fh * 1.45
  const frames = [-1, 0, 1]
  for (const i of frames) {
    const fx = c.width / 2 - fw / 2 + i * (fw + 10)
    g.save()
    g.beginPath()
    g.roundRect(fx, band, fw, fh, 4)
    g.clip()
    g.fillStyle = t.tint ?? '#c9b8e8'
    g.fillRect(fx, band, fw, fh)
    if (img) cover(g, img, fx, band, fw, fh)
    if (i !== 0) {
      g.fillStyle = 'rgba(42,34,48,0.55)'
      g.fillRect(fx, band, fw, fh)
    }
    g.restore()
  }
  // play badge
  const cx = c.width / 2
  const cy = c.height / 2
  const r = fh * 0.2
  g.fillStyle = 'rgba(255,250,245,0.92)'
  g.beginPath()
  g.arc(cx, cy, r, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = '#3a2a4a'
  g.beginPath()
  g.moveTo(cx - r * 0.32, cy - r * 0.45)
  g.lineTo(cx + r * 0.5, cy)
  g.lineTo(cx - r * 0.32, cy + r * 0.45)
  g.closePath()
  g.fill()
  // a little paper tab with the caption
  if (t.text.trim()) {
    g.font = `600 ${band * 0.82}px ${HAND}`
    const cap = clip(t.text.trim().split('\n')[0], 28)
    const tw = Math.min(c.width * 0.55, g.measureText(cap).width + 24)
    g.save()
    g.translate(c.width - tw / 2 - 14, c.height - band * 0.55)
    g.rotate(-0.03)
    g.fillStyle = '#fffaf2'
    g.fillRect(-tw / 2, -band * 0.6, tw, band * 1.2)
    g.fillStyle = '#3a2a4a'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(cap, 0, 2, tw - 16)
    g.restore()
  }
  return { shape: 'film', size: [W, 0.004, D], top: texture(c), back: base, edge: base, density: 900, rough: 0.35 }
}

const SHELLS = ['#3a2f45', '#f3eee6', '#9fc7ef', '#f2a7bd', '#2f6f73']

async function cassette(t: Thing): Promise<Look> {
  const W = 0.1
  const D = 0.064
  const S = 640 / W
  const [c, g] = canvas(W * S, D * S)
  const shell = SHELLS[hash(t.id) % SHELLS.length]
  const dark = shell === '#3a2f45' || shell === '#2f6f73'
  g.fillStyle = shell
  g.fillRect(0, 0, c.width, c.height)
  // moulded rim
  g.strokeStyle = dark ? 'rgba(255,255,255,0.12)' : 'rgba(40,30,50,0.14)'
  g.lineWidth = 6
  g.strokeRect(10, 10, c.width - 20, c.height - 20)
  // screws
  g.fillStyle = dark ? '#8d8596' : '#b9b0a6'
  for (const [x, y] of [[26, 26], [c.width - 26, 26], [26, c.height - 26], [c.width - 26, c.height - 26], [c.width / 2, c.height - 30]]) {
    g.beginPath()
    g.arc(x, y, 9, 0, Math.PI * 2)
    g.fill()
  }
  // paper label
  const lx = 46
  const ly = 34
  const lw = c.width - 92
  const lh = c.height * 0.62
  const label = t.tint ?? pastelOf(t.id)
  g.fillStyle = '#fffaf2'
  g.beginPath()
  g.roundRect(lx, ly, lw, lh, 14)
  g.fill()
  g.fillStyle = label
  g.fillRect(lx, ly, lw, lh * 0.2)
  g.fillRect(lx, ly + lh * 0.86, lw, lh * 0.14)
  // window with reels
  const wy = ly + lh * 0.42
  const wh = lh * 0.36
  const ww = lw * 0.56
  const wx = c.width / 2 - ww / 2
  g.fillStyle = '#4a3c42'
  g.beginPath()
  g.roundRect(wx, wy, ww, wh, wh / 2)
  g.fill()
  g.fillStyle = '#6b4a3a'
  g.beginPath()
  g.roundRect(wx + ww * 0.2, wy + wh * 0.18, ww * 0.6, wh * 0.64, 6)
  g.fill()
  for (const rx of [wx + wh / 2 + 6, wx + ww - wh / 2 - 6]) {
    g.fillStyle = '#fffaf2'
    g.beginPath()
    g.arc(rx, wy + wh / 2, wh * 0.38, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#4a3c42'
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      g.fillRect(rx + Math.cos(a) * wh * 0.22 - 3, wy + wh / 2 + Math.sin(a) * wh * 0.22 - 3, 6, 6)
    }
    g.beginPath()
    g.arc(rx, wy + wh / 2, wh * 0.11, 0, Math.PI * 2)
    g.fill()
  }
  // the caption, handwritten on the lines
  g.fillStyle = '#3a2a4a'
  g.textAlign = 'left'
  g.textBaseline = 'alphabetic'
  const fs = lh * 0.17
  g.font = `600 ${fs}px ${HAND}`
  const cap = clip(t.text.trim().split('\n')[0] || 'Voice note', 34)
  g.fillText(cap, lx + 22, ly + lh * 0.37, lw - 44)
  g.strokeStyle = 'rgba(58,42,74,0.18)'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(lx + 18, ly + lh * 0.39)
  g.lineTo(lx + lw - 18, ly + lh * 0.39)
  g.stroke()
  g.font = `700 ${fs * 0.8}px ${HAND}`
  g.fillText('A', lx + 16, ly + lh * 0.16)
  return { shape: 'cassette', size: [W, 0.012, D], top: texture(c), back: darken(shell, 0.08), edge: darken(shell, 0.12), density: 1100, rough: 0.4 }
}

async function note(t: Thing): Promise<Look> {
  const W = 0.1
  const D = 0.112
  const S = 560 / W
  const [c, g] = canvas(W * S, D * S)
  const paper = paperOf(t.id)
  g.fillStyle = paper
  g.fillRect(0, 0, c.width, c.height)
  grain(g, c.width, c.height, t.id, 0.04)
  // ruled lines
  const pad = c.width * 0.1
  const text = t.text.trim() || '…'
  let fs = c.width * 0.16
  g.font = `500 ${fs}px ${HAND}`
  let lines = wrap(g, text, c.width - pad * 2)
  while (lines.length * fs * 1.15 > c.height - pad * 2 && fs > c.width * 0.07) {
    fs *= 0.9
    g.font = `500 ${fs}px ${HAND}`
    lines = wrap(g, text, c.width - pad * 2)
  }
  const lh = fs * 1.15
  const maxLines = Math.floor((c.height - pad * 2) / lh)
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines)
    lines[maxLines - 1] = clip(`${lines[maxLines - 1]} …`, 60)
  }
  g.strokeStyle = 'rgba(90,110,170,0.16)'
  g.lineWidth = 2
  for (let y = pad + lh * 0.95; y < c.height - pad * 0.6; y += lh) {
    g.beginPath()
    g.moveTo(pad * 0.5, y)
    g.lineTo(c.width - pad * 0.5, y)
    g.stroke()
  }
  g.fillStyle = '#3a2a4a'
  g.textBaseline = 'alphabetic'
  lines.forEach((l, i) => g.fillText(l, pad, pad + lh * (i + 0.8)))
  // a soft fold across the middle
  const fy = c.height * (0.48 + rnd(t.id, 4) * 0.06)
  const fold = g.createLinearGradient(0, fy - 22, 0, fy + 22)
  fold.addColorStop(0, 'rgba(0,0,0,0)')
  fold.addColorStop(0.48, 'rgba(60,40,70,0.09)')
  fold.addColorStop(0.5, 'rgba(255,255,255,0.35)')
  fold.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fold
  g.fillRect(0, fy - 22, c.width, 44)
  return { shape: 'note', size: [W, 0.004, D], top: texture(c), back: darken(paper, 0.05), edge: darken(paper, 0.08), density: 600, rough: 0.9 }
}

async function sticker(t: Thing): Promise<Look> {
  const img = t.sticker ? await loadImage(keepsakeUrl(t.sticker)).catch(() => null) : null
  if (!img) return note(t)
  const longest = 0.12
  const aspect = img.width / img.height
  const pad = 18
  const max = 512
  const iw = aspect >= 1 ? max - pad * 2 : (max - pad * 2) * aspect
  const ih = aspect >= 1 ? (max - pad * 2) / aspect : max - pad * 2
  const cw = iw + pad * 2
  const ch = ih + pad * 2
  // die-cut edge: the cut-out drawn round in a circle, then filled white
  const [edge, eg] = canvas(cw, ch)
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2
    eg.drawImage(img, pad + Math.cos(a) * 9, pad + Math.sin(a) * 9, iw, ih)
  }
  eg.globalCompositeOperation = 'source-in'
  eg.fillStyle = '#fffdf8'
  eg.fillRect(0, 0, cw, ch)
  const [front, fg] = canvas(cw, ch)
  fg.drawImage(edge, 0, 0)
  fg.drawImage(img, pad, pad, iw, ih)
  const [back, bg] = canvas(cw, ch)
  bg.drawImage(edge, 0, 0)
  bg.globalCompositeOperation = 'source-in'
  bg.fillStyle = '#efe8dc'
  bg.fillRect(0, 0, cw, ch)
  const W = aspect >= 1 ? longest : longest * (cw / ch)
  const D = aspect >= 1 ? longest * (ch / cw) : longest
  return { shape: 'sticker', size: [W, 0.005, D], top: texture(front), back: texture(back), edge: '#fffdf8', density: 500, cutout: true, rough: 0.7 }
}

// ------------------------------------------------------------------ the box itself

/** Fabric lining for the inside of the box: a soft weave in a light version of the box colour. */
export function liningTexture(color: string) {
  // printed lining paper: cream ground with little flowers and leaves, like the inside of a gift box
  const S = 512
  const [c, g] = canvas(S, S)
  g.fillStyle = mix(color, '#fff7ee', 0.82)
  g.fillRect(0, 0, S, S)
  const petal = mix(color, '#ffffff', 0.25)
  const petalDeep = darken(color, 0.08)
  const leaf = mix('#7fbf8a', color, 0.15)
  const flower = (x: number, y: number, r: number, col: string, rot: number) => {
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.fillStyle = col
    for (let i = 0; i < 5; i++) {
      g.rotate((Math.PI * 2) / 5)
      g.beginPath()
      g.ellipse(0, -r * 0.62, r * 0.42, r * 0.58, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = '#ffe08a'
    g.beginPath()
    g.arc(0, 0, r * 0.3, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  const sprig = (x: number, y: number, rot: number) => {
    g.save()
    g.translate(x, y)
    g.rotate(rot)
    g.fillStyle = leaf
    for (const sd of [-1, 1]) {
      g.beginPath()
      g.ellipse(sd * 5, 0, 7, 3.2, sd * 0.5, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  // a seamless scatter: every motif is drawn 9 times (offset by the tile size) so edges wrap
  const motifs = Array.from({ length: 26 }, (_, i) => ({ x: rnd(color + 'x', i) * S, y: rnd(color + 'y', i) * S, k: i }))
  for (const m of motifs)
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S]) {
        const x = m.x + ox
        const y = m.y + oy
        if (m.k % 3 === 2) sprig(x, y, m.k)
        else flower(x, y, 11 + (m.k % 4) * 2, m.k % 2 ? petal : petalDeep, m.k * 0.7)
      }
  // tiny dots between the flowers
  g.fillStyle = mix(color, '#ffffff', 0.45)
  for (let i = 0; i < 120; i++) {
    g.beginPath()
    g.arc(rnd(color + 'd', i) * S, rnd(color + 'e', i) * S, 2, 0, Math.PI * 2)
    g.fill()
  }
  grain(g, S, S, color, 0.05, 2400)
  const t = texture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** A warm wooden tabletop for the box to sit on, fading out at the edges into the blurred room. */
export function tableTextures() {
  const S = 512
  const [c, g] = canvas(S, S)
  const planks = 6
  for (let i = 0; i < planks; i++) {
    const y = (S / planks) * i
    g.fillStyle = mix('#d9a77a', '#c48d5f', rnd('plank', i))
    g.fillRect(0, y, S, S / planks)
    g.strokeStyle = 'rgba(120, 70, 40, 0.12)'
    g.lineWidth = 2
    for (let k = 0; k < 6; k++) {
      const yy = y + 6 + k * (S / planks / 6)
      g.beginPath()
      g.moveTo(0, yy)
      g.bezierCurveTo(S * 0.3, yy + 4 * Math.sin(i + k), S * 0.7, yy - 4 * Math.cos(i * 2 + k), S, yy)
      g.stroke()
    }
    g.fillStyle = 'rgba(90, 50, 30, 0.35)'
    g.fillRect(0, y, S, 2)
  }
  grain(g, S, S, 'table', 0.05, 3000)
  const map = texture(c)
  const [a, ag] = canvas(256, 256)
  const r = ag.createRadialGradient(128, 128, 20, 128, 128, 128)
  r.addColorStop(0, '#ffffff')
  r.addColorStop(0.45, '#ffffff')
  r.addColorStop(0.92, '#000000')
  ag.fillStyle = r
  ag.fillRect(0, 0, 256, 256)
  const alpha = texture(a)
  return { map, alpha }
}

/** Kraft-card texture for the outside of the box. */
export function cardTexture(color: string) {
  const [c, g] = canvas(256, 256)
  g.fillStyle = color
  g.fillRect(0, 0, 256, 256)
  grain(g, 256, 256, `${color}card`, 0.07, 2200)
  g.globalAlpha = 0.05
  g.strokeStyle = '#3a2a4a'
  for (let i = 0; i < 30; i++) {
    const y = rnd(color, i) * 256
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(256, y + (rnd(color, i + 40) - 0.5) * 8)
    g.stroke()
  }
  const t = texture(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

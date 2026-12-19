import { del, get, set } from 'idb-keyval'
import { useEffect, useState } from 'react'
import { uid } from './memories'

/** A copy saved to the signed-in account, if there is one (cloud.ts is only loaded when needed). */
const remote = (id: string) => import('./cloud').then((c) => c.fetchRemoteBlob(id)).catch(() => null)

/**
 * Photos live in IndexedDB (localStorage is too small for images); the memory itself only
 * keeps the photo id. Ids starting with "demo:" are illustrations drawn on the fly; "asset:" ids are bundled photos.
 */

export async function savePhoto(file: File): Promise<string> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  const blob = await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('Could not read that image'))), 'image/jpeg', 0.84))
  const id = `img:${uid()}`
  await set(id, blob)
  return id
}

export const deletePhoto = (id?: string) => (id?.startsWith('img:') ? del(id) : Promise.resolve())

const urls = new Map<string, string>()

export async function photoUrl(id: string): Promise<string | null> {
  const hit = urls.get(id)
  if (hit) return hit
  let url: string | null = null
  if (id.startsWith('demo:')) url = drawDemo(id.slice(5))
  else if (id.startsWith('asset:')) url = `${import.meta.env.BASE_URL}keepsakes/${id.slice(6)}`
  else {
    const blob = (await get<Blob>(id)) ?? (await remote(id))
    if (blob) url = URL.createObjectURL(blob)
  }
  if (url) urls.set(id, url)
  return url
}

export function usePhotoUrl(id?: string) {
  const [url, setUrl] = useState<string | null>(() => (id ? urls.get(id) ?? null : null))
  useEffect(() => {
    let live = true
    if (!id) {
      setUrl(null)
      return
    }
    photoUrl(id).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [id])
  return url
}

// ------------------------------------------------------------------ demo illustrations

function drawDemo(name: string) {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 800
  const g = c.getContext('2d')!
  const W = c.width
  const H = c.height
  const sky = (stops: string[]) => {
    const gr = g.createLinearGradient(0, 0, 0, H)
    stops.forEach((s, i) => gr.addColorStop(i / (stops.length - 1), s))
    g.fillStyle = gr
    g.fillRect(0, 0, W, H)
  }
  const circle = (x: number, y: number, r: number, fill: string) => {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
  }
  const poly = (pts: number[][], fill: string) => {
    g.beginPath()
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }

  if (name === 'sunset') {
    sky(['#3d2c6b', '#b7558f', '#ff9e7a', '#ffd56b'])
    circle(W / 2, H * 0.58, 110, '#fff1c9')
    g.fillStyle = '#2f3e75'
    g.fillRect(0, H * 0.62, W, H)
    g.strokeStyle = 'rgba(255,214,150,0.7)'
    g.lineWidth = 6
    for (let i = 0; i < 9; i++) {
      const y = H * 0.66 + i * 26
      const w = 220 - i * 18
      g.beginPath()
      g.moveTo(W / 2 - w / 2, y)
      g.lineTo(W / 2 + w / 2, y)
      g.stroke()
    }
    poly([[0, H], [0, H * 0.86], [W * 0.35, H * 0.9], [W, H * 0.84], [W, H]], '#e8c08e')
  } else if (name === 'mountains') {
    sky(['#8ecbff', '#cfeaff', '#fff6e8'])
    circle(W * 0.75, H * 0.2, 55, '#fffdf0')
    poly([[0, H * 0.75], [W * 0.3, H * 0.35], [W * 0.62, H * 0.75]], '#7a8fc9')
    poly([[W * 0.3, H * 0.35], [W * 0.38, H * 0.45], [W * 0.3, H * 0.43], [W * 0.23, H * 0.46]], '#ffffff')
    poly([[W * 0.3, H * 0.8], [W * 0.68, H * 0.28], [W * 1.05, H * 0.8]], '#5b6fb0')
    poly([[W * 0.68, H * 0.28], [W * 0.77, H * 0.4], [W * 0.68, H * 0.37], [W * 0.6, H * 0.39]], '#ffffff')
    poly([[0, H], [0, H * 0.74], [W * 0.5, H * 0.7], [W, H * 0.76], [W, H]], '#6cc57c')
    poly([[0, H], [0, H * 0.86], [W, H * 0.82], [W, H]], '#4fa862')
    circle(W * 0.22, H * 0.16, 34, '#ffffff')
    circle(W * 0.3, H * 0.15, 44, '#ffffff')
    circle(W * 0.38, H * 0.17, 30, '#ffffff')
  } else if (name === 'city') {
    sky(['#14163a', '#3b2c6b', '#7a4f8f'])
    for (let i = 0; i < 70; i++) circle(Math.random() * W, Math.random() * H * 0.5, Math.random() * 2 + 0.6, '#fff8d6')
    circle(W * 0.8, H * 0.14, 40, '#fff1c9')
    let x = 0
    while (x < W) {
      const bw = 50 + Math.random() * 60
      const bh = 180 + Math.random() * 260
      g.fillStyle = '#231d45'
      g.fillRect(x, H * 0.82 - bh, bw - 6, bh)
      for (let wy = H * 0.82 - bh + 14; wy < H * 0.8; wy += 26)
        for (let wx = x + 8; wx < x + bw - 16; wx += 16)
          if (Math.random() < 0.55) {
            g.fillStyle = Math.random() < 0.8 ? '#ffd56b' : '#ff9e7a'
            g.fillRect(wx, wy, 8, 12)
          }
      x += bw
    }
    poly([[0, H], [0, H * 0.8], [W * 0.5, H * 0.86], [W, H * 0.78], [W, H]], '#2d5b4f')
  } else {
    sky(['#ffe4ec', '#ffd0e0'])
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['#8ecbff', '#ffd56b', '#b48cf0', '#7fd6c8', '#ff9e7a'][i % 5]
      g.fillRect(Math.random() * W, Math.random() * H, 10, 6)
    }
    const layer = (y: number, w: number, h: number, fill: string) => {
      g.fillStyle = fill
      g.beginPath()
      g.roundRect(W / 2 - w / 2, y, w, h, 24)
      g.fill()
    }
    g.fillStyle = '#fffaf5'
    g.fillRect(W * 0.12, H * 0.8, W * 0.76, 22)
    layer(H * 0.6, W * 0.66, H * 0.2, '#f48fb1')
    layer(H * 0.44, W * 0.5, H * 0.18, '#fff3e6')
    for (let i = 0; i < 7; i++) circle(W * 0.27 + i * 48, H * 0.62, 20, '#fff3e6')
    for (let i = -1; i <= 1; i++) {
      g.fillStyle = '#8ecbff'
      g.fillRect(W / 2 + i * 70 - 8, H * 0.32, 16, H * 0.12)
      circle(W / 2 + i * 70, H * 0.3, 12, '#ffd56b')
      circle(W / 2 + i * 70, H * 0.295, 6, '#fff8d6')
    }
  }
  return c.toDataURL('image/jpeg', 0.88)
}

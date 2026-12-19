import { del, get, set } from 'idb-keyval'
import { useEffect, useRef, useState } from 'react'
import { uid } from './memories'

/** A copy saved to the signed-in account, if there is one (cloud.ts is only loaded when needed). */
const remote = (id: string) => import('./cloud').then((c) => c.fetchRemoteBlob(id)).catch(() => null)

/**
 * Videos and voice notes live in IndexedDB next to the photos (see photos.ts); a memory only keeps the id.
 * Ids start with "vid:" or "aud:".
 */

export type MediaKind = 'vid' | 'aud'

export async function saveMedia(blob: Blob, kind: MediaKind): Promise<string> {
  const id = `${kind}:${uid()}`
  await set(id, blob)
  return id
}

export const deleteMedia = (id?: string) => (id && /^(vid|aud):/.test(id) ? del(id) : Promise.resolve())

const urls = new Map<string, string>()

export async function mediaUrl(id: string): Promise<string | null> {
  const hit = urls.get(id)
  if (hit) return hit
  const blob = (await get<Blob>(id)) ?? (await remote(id))
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  urls.set(id, url)
  return url
}

export function useMediaUrl(id?: string) {
  const [url, setUrl] = useState<string | null>(() => (id ? urls.get(id) ?? null : null))
  useEffect(() => {
    let live = true
    if (!id) return setUrl(null)
    mediaUrl(id).then((u) => live && setUrl(u))
    return () => {
      live = false
    }
  }, [id])
  return url
}

/** A still from a video (about a second in), as a JPEG blob, for the film strip in the box. */
export async function videoPoster(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const v = document.createElement('video')
    v.muted = true
    v.playsInline = true
    v.src = url
    await new Promise<void>((ok, fail) => {
      v.onloadeddata = () => ok()
      v.onerror = () => fail(new Error('Could not read that video'))
    })
    v.currentTime = Math.min(1, (v.duration || 2) / 2)
    await new Promise<void>((ok) => (v.onseeked = () => ok()))
    const c = document.createElement('canvas')
    const scale = Math.min(1, 900 / Math.max(v.videoWidth, v.videoHeight))
    c.width = Math.round(v.videoWidth * scale)
    c.height = Math.round(v.videoHeight * scale)
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    return await new Promise<Blob>((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('No frame'))), 'image/jpeg', 0.84))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** The main colour of an image (most common saturated hue, softened), as a hex string. */
export async function dominantColor(src: string | Blob): Promise<string> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src)
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    await img.decode()
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0, 32, 32)
    const d = g.getImageData(0, 0, 32, 32).data
    const bins = new Map<number, { n: number; r: number; g: number; b: number }>()
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2]
      const max = Math.max(r, gg, b), min = Math.min(r, gg, b)
      const sat = max ? (max - min) / max : 0
      const w = 0.2 + sat * 2 // favour colourful pixels over greys
      const key = ((r >> 5) << 6) | ((gg >> 5) << 3) | (b >> 5)
      const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 }
      bin.n += w
      bin.r += r * w
      bin.g += gg * w
      bin.b += b * w
      bins.set(key, bin)
    }
    let best = { n: 0, r: 200, g: 180, b: 170 }
    for (const bin of bins.values()) if (bin.n > best.n) best = bin
    // soften toward paper so it suits the pastel house
    const mix = (v: number) => Math.round((v / (best.n || 1)) * 0.75 + 255 * 0.25)
    return `#${[best.r, best.g, best.b].map((v) => mix(v).toString(16).padStart(2, '0')).join('')}`
  } catch {
    return '#f4c7b8'
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url)
  }
}

/** Record from the microphone. `start()` asks for permission; `stop()` resolves with the recording. */
export function useRecorder(maxSeconds = 60) {
  const [state, setState] = useState<'idle' | 'recording' | 'denied'>('idle')
  const [seconds, setSeconds] = useState(0)
  const rec = useRef<MediaRecorder | null>(null)
  const done = useRef<((b: Blob | null) => void) | null>(null)
  const timer = useRef<number>(0)

  const stop = () =>
    new Promise<Blob | null>((ok) => {
      if (!rec.current || rec.current.state === 'inactive') return ok(null)
      done.current = ok
      rec.current.stop()
    })

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const chunks: Blob[] = []
      const r = new MediaRecorder(stream)
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        clearInterval(timer.current)
        setState('idle')
        done.current?.(chunks.length ? new Blob(chunks, { type: r.mimeType }) : null)
        done.current = null
      }
      rec.current = r
      r.start()
      setSeconds(0)
      setState('recording')
      const t0 = Date.now()
      timer.current = window.setInterval(() => {
        const s = (Date.now() - t0) / 1000
        setSeconds(s)
        if (s >= maxSeconds) void stop()
      }, 100)
    } catch {
      setState('denied')
    }
  }

  useEffect(() => () => {
    clearInterval(timer.current)
    if (rec.current?.state === 'recording') rec.current.stop()
  }, [])

  return { state, seconds, start, stop }
}

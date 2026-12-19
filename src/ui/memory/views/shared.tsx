import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { dominantColor } from '../../../media'
import { usePhotoUrl } from '../../../photos'
import { mascot, type MochiPose } from '../../icons'

/** Keep getting pointer events while dragging, even off the element (never throws). */
export function capture(e: React.PointerEvent) {
  try {
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  } catch {
    /* synthetic or already-released pointer */
  }
}

/** A stored photo (img:, demo: or asset: id), with a soft placeholder while it loads. */
export function Photo({ id, className = '', style, alt = '' }: { id: string; className?: string; style?: CSSProperties; alt?: string }) {
  const url = usePhotoUrl(id)
  return url ? (
    <img className={className} style={style} src={url} alt={alt} draggable={false} />
  ) : (
    <div className={`view-img-wait ${className}`} style={style} />
  )
}

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`

/** Small stable number from a string (for per-thing angles, paths and colours). */
export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Deterministic 0..1 values from a string, one per index. */
export const rand = (s: string, i = 0) => (hash(`${s}:${i}`) % 10000) / 10000

/** Warm, glowy colours for tape, fireflies and labels. */
export const WARM = ['#ffd56b', '#ffb86b', '#ff9e7a', '#f4a6b8', '#c9e98a', '#9fe6d8', '#ffe39a', '#b48cf0']
export const warmOf = (id: string) => WARM[hash(id) % WARM.length]

/** The main colour of a picked photo, for tape and glow; a warm fallback if it can't be read. */
export async function tintOf(file: Blob) {
  try {
    return await dominantColor(file)
  } catch {
    return WARM[Math.floor(Math.random() * WARM.length)]
  }
}

export function useMediaQuery(query: string) {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const fn = () => setOn(mq.matches)
    fn()
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [query])
  return on
}

export const useReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)')

/**
 * Press and hold for `ms` to do something (seal a capsule, twist a lid). Works with a pointer and with
 * Space / Enter held down. Letting go early drains the ring back to empty.
 */
export function useHold(ms: number, onDone: () => void, enabled = true) {
  const [progress, setProgress] = useState(0)
  const holding = useRef(false)
  const p = useRef(0)
  const raf = useRef(0)
  const last = useRef(0)
  const done = useRef(onDone)
  done.current = onDone

  const tick = (t: number) => {
    const dt = last.current ? t - last.current : 16
    last.current = t
    p.current = holding.current ? Math.min(1, p.current + dt / ms) : Math.max(0, p.current - dt / (ms * 0.35))
    setProgress(p.current)
    if (p.current >= 1) {
      holding.current = false
      raf.current = 0
      done.current()
      return
    }
    if (holding.current || p.current > 0) raf.current = requestAnimationFrame(tick)
    else raf.current = 0
  }
  const loop = () => {
    if (!raf.current) {
      last.current = 0
      raf.current = requestAnimationFrame(tick)
    }
  }
  const press = () => {
    if (!enabled || p.current >= 1) return
    holding.current = true
    loop()
  }
  const release = () => {
    holding.current = false
    loop()
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const reset = () => {
    p.current = 0
    setProgress(0)
  }

  return {
    progress,
    reset,
    handlers: {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.button !== 0) return
        capture(e)
        press()
      },
      onPointerUp: release,
      onPointerCancel: release,
      onLostPointerCapture: release,
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key !== ' ' && e.key !== 'Enter') return
        e.preventDefault()
        if (!e.repeat) press()
      },
      onKeyUp: (e: React.KeyboardEvent) => {
        if (e.key !== ' ' && e.key !== 'Enter') return
        e.preventDefault()
        release()
      },
      onBlur: release,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    },
  }
}

/** A progress ring (0..1) drawn around a round button. */
export function Ring({ progress, size = 120, stroke = 6, className = '' }: { progress: number; size?: number; stroke?: number; className?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.18} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - progress)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  )
}

/** Mochi, hidden quietly if the picture isn't there yet. */
export function Mochi({ pose, className = '' }: { pose: MochiPose; className?: string }) {
  const [broken, setBroken] = useState(false)
  useEffect(() => setBroken(false), [pose])
  if (broken) return null
  return <img className={className} src={mascot(pose)} alt="" draggable={false} onError={() => setBroken(true)} />
}

/** A little celebratory burst of confetti dots. */
export function Burst({ colors = WARM, count = 14 }: { colors?: string[]; count?: number }) {
  return (
    <div className="view-burst" aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2
        const d = 70 + (i % 3) * 26
        return (
          <i
            key={i}
            style={
              {
                '--dx': `${Math.cos(a) * d}px`,
                '--dy': `${Math.sin(a) * d}px`,
                background: colors[i % colors.length],
                animationDelay: `${(i % 4) * 30}ms`,
              } as CSSProperties
            }
          />
        )
      })}
    </div>
  )
}

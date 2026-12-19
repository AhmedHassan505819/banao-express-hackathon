import { ImagePlus, RefreshCw, Vibrate } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent as ReactPointerEvent } from 'react'
import type { Memory } from '../../memories'
import { deletePhoto, savePhoto, usePhotoUrl } from '../../photos'
import { useStore } from '../../store'
import { MemoryStage } from './MemoryStage'
import { tintOf, useReducedMotion, capture } from './views/shared'
import './views.css'

const STYLES = [
  { id: 'wood', label: 'Wood' },
  { id: 'polaroid', label: 'Instant' },
  { id: 'gold', label: 'Gold' },
  { id: 'washi', label: 'Washi tape' },
] as const
type FrameStyle = (typeof STYLES)[number]['id']
const isStyle = (s?: string): s is FrameStyle => STYLES.some((x) => x.id === s)

const DEVELOP_MS = 4000
const smooth = (x: number) => x * x * (3 - 2 * x)

/** One favourite photo on an easel: drop it in, watch it develop, write a caption, choose the frame. */
export default function FrameStudio({ m }: { m: Memory }) {
  const t = m.things[0]
  const style: FrameStyle = isStyle(t?.mood) ? t.mood : 'wood'
  const url = usePhotoUrl(t?.photo)
  const reduced = useReducedMotion()

  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const [aspect, setAspect] = useState(4 / 5)
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  const [shift, setShift] = useState(0)
  const [dev, setDev] = useState(1)
  const devRef = useRef(1)
  const boost = useRef(0)
  const raf = useRef(0)
  const frameRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const develop = () => {
    if (reduced) {
      devRef.current = 1
      setDev(1)
      return
    }
    devRef.current = 0
    boost.current = 0
    setDev(0)
    cancelAnimationFrame(raf.current)
    let last = performance.now()
    const step = (now: number) => {
      const dt = now - last
      last = now
      boost.current = Math.max(0, boost.current - dt / 900)
      devRef.current = Math.min(1, devRef.current + (dt / DEVELOP_MS) * (1 + boost.current * 5))
      setDev(devRef.current)
      if (devRef.current < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
  }

  const choose = async (file?: File | null) => {
    if (!file || busy) return
    if (!file.type.startsWith('image/')) {
      alert('That doesn’t look like a photo. Try a JPG or PNG.')
      return
    }
    setBusy(true)
    try {
      const [photo, tint] = await Promise.all([savePhoto(file), tintOf(file)])
      const st = useStore.getState()
      if (t) {
        void deletePhoto(t.photo)
        st.editThing(m.id, t.id, { photo, tint })
      } else st.addThing(m.id, { text: '', photo, tint, mood: style })
      develop()
    } catch {
      alert("Sorry, that photo couldn't be read. Try a JPG or PNG.")
    } finally {
      setBusy(false)
    }
  }

  const setStyle = (s: FrameStyle) => {
    const st = useStore.getState()
    if (t) st.editThing(m.id, t.id, { mood: s })
    else st.addThing(m.id, { text: '', mood: s })
  }
  const setCaption = (text: string) => {
    const st = useStore.getState()
    if (t) st.editThing(m.id, t.id, { text })
    else st.addThing(m.id, { text, mood: style })
  }

  // tilt toward the pointer
  const onMove = (e: ReactPointerEvent) => {
    if (reduced || shaking.current) return
    const r = frameRef.current?.getBoundingClientRect()
    if (!r) return
    const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width * 0.9)))
    const y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height * 0.9)))
    setTilt({ x, y })
  }

  // shake it (like an instant photo) to hurry it along
  const shaking = useRef<{ x0: number; last: number; dir: number } | null>(null)
  const developing = dev < 1 && !!url
  const kick = (amount: number) => {
    boost.current = Math.min(1, boost.current + amount)
  }
  const shakeDown = (e: ReactPointerEvent) => {
    if (!developing || reduced || e.button !== 0) return
    capture(e)
    shaking.current = { x0: e.clientX, last: e.clientX, dir: 0 }
  }
  const shakeMove = (e: ReactPointerEvent) => {
    const s = shaking.current
    if (!s) return
    const dv = e.clientX - s.last
    const dir = Math.sign(dv)
    if (dir && dir !== s.dir) {
      kick(0.35)
      s.dir = dir
    }
    s.last = e.clientX
    setShift(Math.max(-40, Math.min(40, (e.clientX - s.x0) * 0.5)))
  }
  const shakeUp = () => {
    shaking.current = null
    setShift(0)
  }
  const shakeButton = () => {
    kick(1)
    if (reduced) return
    let n = 0
    const wob = () => {
      setShift(Math.sin(n * 1.4) * 26 * (1 - n / 14))
      if (++n < 14) window.setTimeout(wob, 45)
      else setShift(0)
    }
    wob()
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    void choose(e.dataTransfer.files?.[0])
  }

  const d = smooth(dev)
  const photoStyle: CSSProperties =
    dev < 1
      ? {
          filter: `sepia(${(1 - d) * 0.6}) saturate(${0.15 + d * 0.85}) brightness(${0.3 + d * 0.7}) contrast(${0.65 + d * 0.35}) blur(${(1 - d) * 1.6}px)`,
        }
      : {}

  const caption = (
    <textarea
      className="frame-caption"
      rows={1}
      maxLength={120}
      placeholder="Write a caption…"
      aria-label="Caption"
      value={t?.text ?? ''}
      onChange={(e) => setCaption(e.target.value)}
    />
  )

  return (
    <MemoryStage m={m} meta={url ? '1 photo' : 'empty'}>
      <div
        className="frame"
        onPointerMove={onMove}
        onPointerLeave={() => setTilt({ x: 0, y: 0 })}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
        }}
        onDrop={onDrop}
      >
        <div className="frame-rig">
        <div className="frame-easel" aria-hidden>
          <i className="leg b" />
          <i className="leg l" />
          <i className="leg r" />
          <i className="frame-ledge" />
        </div>
        <div
          ref={frameRef}
          className={`frame-holder ${developing ? 'developing' : ''}`}
          style={{
            transform: `translateX(${shift}px) rotate(${shift * 0.12}deg) rotateX(${-tilt.y * 7}deg) rotateY(${tilt.x * 9}deg)`,
          }}
          onPointerDown={shakeDown}
          onPointerMove={shakeMove}
          onPointerUp={shakeUp}
          onPointerCancel={shakeUp}
        >
          <div className={`frame-box is-${style} ${over ? 'over' : ''}`}>
            {style === 'washi' && (
              <>
                <i className="frame-tape tl" />
                <i className="frame-tape tr" />
                <i className="frame-tape bl" />
                <i className="frame-tape br" />
              </>
            )}
            {style === 'gold' && (
              <>
                <i className="frame-orn tl" />
                <i className="frame-orn tr" />
                <i className="frame-orn bl" />
                <i className="frame-orn br" />
              </>
            )}
            <div className="frame-mat">
              <div className="frame-photo" style={{ aspectRatio: url ? aspect : 4 / 5 }}>
                {url ? (
                  <>
                    <img
                      src={url}
                      alt={t?.text || m.title}
                      draggable={false}
                      style={photoStyle}
                      onLoad={(e) => {
                        const i = e.currentTarget
                        if (i.naturalWidth && i.naturalHeight) setAspect(Math.max(0.68, Math.min(1.4, i.naturalWidth / i.naturalHeight)))
                      }}
                    />
                    {dev < 1 && <i className="frame-veil" style={{ opacity: Math.pow(1 - d, 1.4) }} />}
                    <i className="frame-glare" style={{ '--gx': `${50 + tilt.x * 40}%`, '--gy': `${40 + tilt.y * 30}%` } as CSSProperties} />
                  </>
                ) : (
                  <button className="frame-drop" onClick={() => fileRef.current?.click()} disabled={busy}>
                    <ImagePlus size={30} strokeWidth={1.8} aria-hidden />
                    <b>{busy ? 'Hanging it…' : over ? 'Let go to hang it' : 'Drop a photo here'}</b>
                    <span>or click to choose one</span>
                  </button>
                )}
              </div>
            </div>
            {style === 'polaroid' && caption}
          </div>
        </div>
        </div>

        {style !== 'polaroid' && <div className="frame-label">{caption}</div>}

        <div className="frame-tools">
          <div className="frame-styles" role="radiogroup" aria-label="Frame">
            {STYLES.map((s) => (
              <button key={s.id} role="radio" aria-checked={style === s.id} className={`chip ${style === s.id ? 'on' : ''}`} onClick={() => setStyle(s.id)}>
                <i className={`frame-swatch is-${s.id}`} aria-hidden /> {s.label}
              </button>
            ))}
          </div>
          <div className="frame-actions">
            {developing && (
              <button className="ghost" onClick={shakeButton}>
                <Vibrate size={15} strokeWidth={2.4} aria-hidden /> Shake it
              </button>
            )}
            {url && (
              <button className="ghost" onClick={() => fileRef.current?.click()} disabled={busy}>
                <RefreshCw size={15} strokeWidth={2.4} aria-hidden /> {busy ? 'Saving…' : 'Swap photo'}
              </button>
            )}
          </div>
        </div>
        {developing && <p className="frame-hint">Developing… give it a shake to hurry it up.</p>}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void choose(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </div>
    </MemoryStage>
  )
}

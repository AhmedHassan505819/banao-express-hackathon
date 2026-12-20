import { Gift, ImagePlus, Lock, LockOpen, Mail, RotateCcw, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { formatDate, isLocked, isSealed, KEEPSAKES, keepsakeUrl, splitDuration, type KeepsakeId, type Memory, type Thing } from '../../memories'
import { savePhoto } from '../../photos'
import { useStore } from '../../store'
import { useNow } from '../../useNow'
import { MemoryStage } from './MemoryStage'
import { Burst, Mochi, Photo, plural, rand, Ring, tintOf, useHold, useReducedMotion, capture } from './views/shared'
import './views.css'

const DAY = 86_400_000
const OPENED = (id: string) => `memory-house:capsule-opened:${id}`
const wasOpened = (id: string) => {
  try {
    return localStorage.getItem(OPENED(id)) === '1'
  } catch {
    return false
  }
}

const longDate = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** A time capsule: filled and sealed with a ritual, guarded while locked, and opened with a twist when its day comes. */
export default function CapsuleRitual({ m }: { m: Memory }) {
  const now = useNow(1000, isSealed(m))
  const [opened, setOpened] = useState(() => wasOpened(m.id))
  const meta = !isSealed(m) ? plural(m.things.length, 'thing') + ' inside' : isLocked(m, now) ? 'sealed' : opened ? 'opened' : 'ready to open'

  return (
    <MemoryStage m={m} meta={meta}>
      {!isSealed(m) ? (
        <Draft m={m} />
      ) : isLocked(m, now) ? (
        <Locked m={m} now={now} />
      ) : opened ? (
        <Opened m={m} />
      ) : (
        <Ready
          m={m}
          onOpen={() => {
            try {
              localStorage.setItem(OPENED(m.id), '1')
            } catch {
              /* private mode: it just asks to be twisted again next time */
            }
            setOpened(true)
          }}
        />
      )}
    </MemoryStage>
  )
}

// ------------------------------------------------------------------ drawing

type LidPose = 'aside' | 'on' | 'off'

/** The capsule itself, drawn in layers so letters can stand inside it and a lid can come and go. */
function Can({
  m,
  lid,
  twist = 0,
  rise = 0,
  padlock,
  plate,
  inside,
  over,
  className = '',
  style,
  lidRef,
}: {
  m: Memory
  lid: LidPose
  twist?: number
  rise?: number
  padlock?: 'none' | 'open' | 'shut' | 'snap'
  plate?: string
  inside?: ReactNode
  over?: ReactNode
  className?: string
  style?: CSSProperties
  lidRef?: React.Ref<HTMLDivElement>
}) {
  const uid = useId().replace(/:/g, '')
  return (
    <div className={`capsule-can lid-${lid} ${className}`} style={{ '--mem': m.color, ...style } as CSSProperties}>
      <svg className="capsule-layer back" viewBox="0 0 240 340" aria-hidden>
        <defs>
          <radialGradient id={`in${uid}`} cx="50%" cy="30%" r="70%">
            <stop offset="0" stopColor="#4a3a5e" />
            <stop offset="1" stopColor="#1f1529" />
          </radialGradient>
        </defs>
        <ellipse cx="120" cy="70" rx="90" ry="22" fill={`url(#in${uid})`} stroke="#3a2a4a" strokeWidth="3" />
      </svg>

      <div className="capsule-inside">{inside}</div>

      <svg className="capsule-layer front" viewBox="0 0 240 340" aria-hidden>
        <defs>
          <linearGradient id={`b${uid}`} x1="0" x2="1">
            <stop offset="0" stopColor="color-mix(in srgb, var(--mem) 62%, #3a2a4a)" />
            <stop offset="0.28" stopColor="var(--mem)" />
            <stop offset="0.42" stopColor="color-mix(in srgb, var(--mem) 40%, #ffffff)" />
            <stop offset="0.6" stopColor="var(--mem)" />
            <stop offset="1" stopColor="color-mix(in srgb, var(--mem) 55%, #3a2a4a)" />
          </linearGradient>
        </defs>
        <path d="M30,70 A90,22 0 0 0 210,70 L210,300 A90,22 0 0 1 30,300 Z" fill={`url(#b${uid})`} stroke="#3a2a4a" strokeWidth="3" strokeLinejoin="round" />
        <path d="M30,70 A90,22 0 0 0 210,70" fill="none" stroke="rgba(255,255,255,0.55)" strokeWidth="2" transform="translate(0 4)" />
        {[118, 262].map((y) => (
          <g key={y}>
            <path d={`M30,${y} A90,22 0 0 0 210,${y}`} fill="none" stroke="rgba(58,42,74,0.35)" strokeWidth="9" />
            <path d={`M30,${y - 3} A90,22 0 0 0 210,${y - 3}`} fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2" />
          </g>
        ))}
        {[44, 196].map((x) => (
          <circle key={x} cx={x} cy={x < 100 ? 128 : 128} r="3.2" fill="rgba(58,42,74,0.45)" />
        ))}
        <rect x="70" y="196" width="100" height="46" rx="10" fill="#fffaf5" stroke="#3a2a4a" strokeWidth="2.5" />
        <text x="120" y="214" textAnchor="middle" className="capsule-plate-k">
          {plate ? 'OPENS' : 'TIME CAPSULE'}
        </text>
        <text x="120" y="233" textAnchor="middle" className="capsule-plate-v">
          {plate ?? '· · ·'}
        </text>
      </svg>

      {over}

      {padlock && padlock !== 'none' && <Padlock state={padlock} />}

      <div ref={lidRef} className="capsule-lid" style={{ '--rise': rise } as CSSProperties}>
        <svg viewBox="0 0 240 110" aria-hidden>
          <defs>
            <linearGradient id={`l${uid}`} x1="0" x2="1">
              <stop offset="0" stopColor="color-mix(in srgb, var(--mem) 50%, #3a2a4a)" />
              <stop offset="0.4" stopColor="color-mix(in srgb, var(--mem) 70%, #ffffff)" />
              <stop offset="1" stopColor="color-mix(in srgb, var(--mem) 45%, #3a2a4a)" />
            </linearGradient>
            <radialGradient id={`t${uid}`} cx="45%" cy="35%" r="70%">
              <stop offset="0" stopColor="color-mix(in srgb, var(--mem) 45%, #ffffff)" />
              <stop offset="1" stopColor="color-mix(in srgb, var(--mem) 85%, #3a2a4a)" />
            </radialGradient>
            <clipPath id={`c${uid}`}>
              <path d="M24,50 L24,80 A96,22 0 0 0 216,80 L216,50 Z" />
            </clipPath>
          </defs>
          <path d="M24,50 L24,80 A96,22 0 0 0 216,80 L216,50 Z" fill={`url(#l${uid})`} />
          <g clipPath={`url(#c${uid})`}>
            <g className="capsule-ridges" style={{ transform: `translateX(${((twist % 14) + 14) % 14}px)` }}>
              {Array.from({ length: 18 }, (_, i) => (
                <line key={i} x1={10 + i * 14} x2={10 + i * 14} y1="48" y2="106" stroke="rgba(58,42,74,0.28)" strokeWidth="4" />
              ))}
            </g>
          </g>
          <path d="M24,50 L24,80 A96,22 0 0 0 216,80 L216,50" fill="none" stroke="#3a2a4a" strokeWidth="3" strokeLinejoin="round" />
          <ellipse cx="120" cy="50" rx="96" ry="22" fill={`url(#t${uid})`} stroke="#3a2a4a" strokeWidth="3" />
          <ellipse cx="120" cy="50" rx="62" ry="13" fill="none" stroke="rgba(58,42,74,0.25)" strokeWidth="2.5" />
          <path d="M66,44 A62,13 0 0 1 150,38" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  )
}

function Padlock({ state }: { state: 'open' | 'shut' | 'snap' }) {
  return (
    <svg className={`capsule-padlock ${state}`} viewBox="0 0 60 74" aria-hidden>
      <path className="shackle" d="M17,36 V22 a13,13 0 0 1 26,0 V36" fill="none" stroke="#3a2a4a" strokeWidth="8" strokeLinecap="round" />
      <path className="shackle" d="M17,36 V22 a13,13 0 0 1 26,0 V36" fill="none" stroke="#e9c46a" strokeWidth="4" strokeLinecap="round" />
      <rect x="6" y="32" width="48" height="38" rx="9" fill="#ffd56b" stroke="#3a2a4a" strokeWidth="3" />
      <rect x="10" y="36" width="20" height="6" rx="3" fill="rgba(255,255,255,0.55)" />
      <circle cx="30" cy="50" r="5" fill="#3a2a4a" />
      <path d="M28,52 h4 l1.5,9 h-7 z" fill="#3a2a4a" />
    </svg>
  )
}

/** One thing standing up inside the open capsule (draft), or its shadow (locked). */
function Standing({ t, i, n, arriving, onClick }: { t: Thing; i: number; n: number; arriving: boolean; onClick?: () => void }) {
  const spread = n <= 1 ? 0.5 : i / (n - 1)
  const x = 20 + spread * 46 + (rand(t.id, 2) * 8 - 4)
  const top = 1 + rand(t.id, 3) * 12 + (i % 2) * 4
  const rot = rand(t.id, 4) * 26 - 13
  const kind = t.photo ? 'photo' : t.sticker ? 'sticker' : 'letter'
  return (
    <button
      className={`capsule-thing ${kind} ${arriving ? 'arriving' : ''}`}
      style={{ left: `${x}%`, top: `${top}%`, rotate: `${rot}deg`, zIndex: i } as CSSProperties}
      onClick={onClick}
      aria-label={kind === 'letter' ? `Letter: ${t.text.slice(0, 40)}` : kind === 'photo' ? 'Photo' : t.sticker ? KEEPSAKES[t.sticker] : 'Thing'}
    >
      {kind === 'photo' && <Photo id={t.photo!} />}
      {kind === 'sticker' && <img src={keepsakeUrl(t.sticker!)} alt="" draggable={false} />}
      {kind === 'letter' && <i className="capsule-seal-dot" />}
    </button>
  )
}

// ------------------------------------------------------------------ draft: fill, pick a day, hold to seal

type When = { kind: 'in'; months: number; minutes?: number } | { kind: 'birthday'; date: string } | { kind: 'date'; date: string }

function unlockTime(w: When): number {
  const d = new Date()
  if (w.kind === 'in') {
    if (w.minutes) return Date.now() + w.minutes * 60_000
    d.setMonth(d.getMonth() + w.months)
    return d.getTime()
  }
  if (!w.date) return NaN
  if (w.kind === 'date') return new Date(`${w.date}T09:00`).getTime()
  const [, mm, dd] = w.date.split('-').map(Number)
  const next = new Date(d.getFullYear(), mm - 1, dd, 9)
  if (next.getTime() <= Date.now()) next.setFullYear(next.getFullYear() + 1)
  return next.getTime()
}

const PRESETS: { label: string; when: When }[] = [
  { label: 'In a minute', when: { kind: 'in', months: 0, minutes: 1 } },
  { label: '1 month', when: { kind: 'in', months: 1 } },
  { label: '6 months', when: { kind: 'in', months: 6 } },
  { label: '1 year', when: { kind: 'in', months: 12 } },
]

interface Flyer {
  key: number
  kind: 'letter' | 'photo' | 'sticker'
  from: DOMRect
  dx: number
  dy: number
  text?: string
  src?: string
  thingId: string | null
}

function Draft({ m }: { m: Memory }) {
  const reduced = useReducedMotion()
  const [when, setWhen] = useState<When>({ kind: 'in', months: 12 })
  const [mode, setMode] = useState<'idle' | 'letter' | 'keepsake'>('idle')
  const [letter, setLetter] = useState('')
  const [peek, setPeek] = useState<string | null>(null)
  const [flyer, setFlyer] = useState<Flyer | null>(null)
  const [arriving, setArriving] = useState<string | null>(null)
  const [sealing, setSealing] = useState(0) // 0 idle, 1 lid on, 2 screwed, 3 locked
  const canRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)
  const photoBtn = useRef<HTMLLabelElement>(null)

  const unlockAt = unlockTime(when)
  const okDate = Number.isFinite(unlockAt) && unlockAt > Date.now()
  const ready = m.things.length > 0 && okDate && !flyer

  /** Send something flying from `el` into the mouth of the capsule. */
  const fly = (el: Element | null, f: Omit<Flyer, 'key' | 'from' | 'dx' | 'dy'>) => {
    const mouth = canRef.current?.getBoundingClientRect()
    if (!el || !mouth || reduced) {
      setArriving(null)
      return
    }
    const from = el.getBoundingClientRect()
    const mouthX = mouth.left + mouth.width / 2
    const mouthY = mouth.top + mouth.height / 2
    setArriving(f.thingId)
    setFlyer({ ...f, key: Date.now(), from, dx: mouthX - (from.left + from.width / 2), dy: mouthY - (from.top + from.height / 2) })
  }

  const foldLetter = () => {
    const text = letter.trim()
    if (!text) return
    const id = useStore.getState().addThing(m.id, { text })
    fly(paperRef.current, { kind: 'letter', text, thingId: id })
    setLetter('')
    setMode('idle')
  }

  const addPhoto = async (file?: File) => {
    if (!file) return
    try {
      const [photo, tint] = await Promise.all([savePhoto(file), tintOf(file)])
      const id = useStore.getState().addThing(m.id, { text: '', photo, tint })
      fly(photoBtn.current, { kind: 'photo', src: URL.createObjectURL(file), thingId: id })
    } catch {
      alert("Sorry, that photo couldn't be read. Try a JPG or PNG.")
    }
  }

  const addKeepsake = (k: KeepsakeId, el: Element) => {
    const id = useStore.getState().addThing(m.id, { text: KEEPSAKES[k], sticker: k })
    fly(el, { kind: 'sticker', src: keepsakeUrl(k), thingId: id })
    setMode('idle')
  }

  const hold = useHold(1600, () => {
    if (!ready) return
    if (reduced) {
      useStore.getState().seal(m.id, unlockAt)
      return
    }
    setSealing(1)
    window.setTimeout(() => setSealing(2), 650)
    window.setTimeout(() => setSealing(3), 1250)
    window.setTimeout(() => useStore.getState().seal(m.id, unlockAt), 2100)
  }, ready && !sealing)

  const things = m.things.slice(-9)
  const peeked = m.things.find((t) => t.id === peek)

  return (
    <div className={`capsule draft ${sealing ? 'sealing' : ''}`}>
      <div className="capsule-scene">
        <Can
          m={m}
          lid={sealing ? 'on' : 'aside'}
          twist={sealing >= 2 ? 70 : 0}
          padlock={sealing >= 3 ? 'snap' : sealing ? 'open' : 'none'}
          plate={okDate ? shortDate(unlockAt) : undefined}
          className={sealing >= 2 ? 'screwing' : ''}
          inside={things.map((t, i) => (
            <Standing key={t.id} t={t} i={i} n={things.length} arriving={arriving === t.id} onClick={() => setPeek(t.id)} />
          ))}
          over={
            <>
              <div ref={canRef} className="capsule-mouth" aria-hidden />
              {sealing >= 3 && <Burst colors={[m.color, '#ffd56b', '#fffaf5', '#b48cf0']} />}
            </>
          }
        />
        <p className="capsule-count">
          {m.things.length ? `${plural(m.things.length, 'thing')} inside${m.things.length > 9 ? ' (the latest 9 shown)' : ''}` : 'Empty, for now.'}
        </p>

        {peeked && (
          <div className="capsule-peek" role="dialog" aria-label="Inside the capsule">
            <button className="icon-btn small capsule-peek-x" aria-label="Close" onClick={() => setPeek(null)}>
              <X size={12} strokeWidth={3} />
            </button>
            <ThingFace t={peeked} />
            <button
              className="ghost"
              onClick={() => {
                useStore.getState().removeThing(m.id, peeked.id)
                setPeek(null)
              }}
            >
              Take it out
            </button>
          </div>
        )}
      </div>

      <div className="capsule-side">
        <section>
          <h3>Fill it</h3>
          <p className="muted">{m.things.length ? 'Anything else for future you?' : 'Write to future you, or tuck in a photo or a keepsake.'}</p>
          {mode === 'letter' ? (
            <div className="capsule-paper" ref={paperRef}>
              <textarea
                autoFocus
                className="capsule-letter-input"
                value={letter}
                placeholder="Dear future me,"
                aria-label="Letter to future you"
                onChange={(e) => setLetter(e.target.value)}
              />
              <div className="capsule-paper-row">
                <button className="ghost" onClick={() => setMode('idle')}>
                  Cancel
                </button>
                <button disabled={!letter.trim()} onClick={foldLetter}>
                  <Mail size={16} strokeWidth={2.4} aria-hidden /> Fold it in
                </button>
              </div>
            </div>
          ) : (
            <div className="capsule-adds">
              <button className="capsule-add" onClick={() => setMode('letter')}>
                <Mail size={20} strokeWidth={2.2} aria-hidden /> Letter
              </button>
              <label className="capsule-add" ref={photoBtn} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget.querySelector('input') as HTMLInputElement)?.click()}>
                <ImagePlus size={20} strokeWidth={2.2} aria-hidden /> Photo
                <input type="file" accept="image/*" hidden onChange={(e) => void addPhoto(e.target.files?.[0])} />
              </label>
              <button className={`capsule-add ${mode === 'keepsake' ? 'on' : ''}`} aria-expanded={mode === 'keepsake'} onClick={() => setMode(mode === 'keepsake' ? 'idle' : 'keepsake')}>
                <Gift size={20} strokeWidth={2.2} aria-hidden /> Keepsake
              </button>
            </div>
          )}
          {mode === 'keepsake' && (
            <div className="keepsakes capsule-keepsakes" role="listbox" aria-label="Keepsakes">
              {(Object.keys(KEEPSAKES) as KeepsakeId[]).map((k) => (
                <button key={k} role="option" aria-selected={false} title={KEEPSAKES[k]} aria-label={KEEPSAKES[k]} onClick={(e) => addKeepsake(k, e.currentTarget)}>
                  <img src={keepsakeUrl(k)} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </section>

        <section>
          <h3>When should it open?</h3>
          <div className="chips">
            {PRESETS.map((p) => (
              <button key={p.label} className={`chip ${JSON.stringify(when) === JSON.stringify(p.when) ? 'on' : ''}`} onClick={() => setWhen(p.when)}>
                {p.label}
              </button>
            ))}
            <label className={`chip ${when.kind === 'birthday' ? 'on' : ''}`}>
              My next birthday
              <input
                type="date"
                aria-label="Your birthday"
                value={when.kind === 'birthday' ? when.date : ''}
                onChange={(e) => setWhen({ kind: 'birthday', date: e.target.value })}
              />
            </label>
            <label className={`chip ${when.kind === 'date' ? 'on' : ''}`}>
              On
              <input
                type="date"
                aria-label="Pick a date"
                min={new Date(Date.now() + DAY).toISOString().slice(0, 10)}
                value={when.kind === 'date' ? when.date : ''}
                onChange={(e) => setWhen({ kind: 'date', date: e.target.value })}
              />
            </label>
          </div>
          <p className="capsule-when">
            {okDate ? (
              <>
                Opens <b>{longDate(unlockAt)}</b>
              </>
            ) : when.kind === 'birthday' ? (
              'Pick your birthday and it opens on the next one.'
            ) : (
              'Pick a day in the future.'
            )}
          </p>
        </section>

        <section className="capsule-seal-row">
          <button className="capsule-hold" disabled={!ready || !!sealing} aria-label="Hold to seal the capsule" {...hold.handlers}>
            <Ring progress={sealing ? 1 : hold.progress} size={112} stroke={7} className="capsule-ring" />
            <Lock size={26} strokeWidth={2.4} aria-hidden />
          </button>
          <div>
            <b>{sealing ? 'Sealing…' : 'Hold to seal'}</b>
            <p className="muted small">
              {!m.things.length ? 'Put at least one thing inside first.' : 'Once sealed, nobody can open or change it until that day. Not even you.'}
            </p>
          </div>
        </section>
      </div>

      {flyer && (
        <div
          key={flyer.key}
          className={`capsule-fly ${flyer.kind}`}
          style={
            {
              left: flyer.from.left,
              top: flyer.from.top,
              width: flyer.kind === 'letter' ? flyer.from.width : 96,
              height: flyer.kind === 'letter' ? flyer.from.height : 96,
              '--dx': `${flyer.dx + (flyer.kind === 'letter' ? 0 : flyer.from.width / 2 - 48)}px`,
              '--dy': `${flyer.dy + (flyer.kind === 'letter' ? 0 : flyer.from.height / 2 - 48)}px`,
            } as CSSProperties
          }
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return
            if (flyer.src?.startsWith('blob:')) URL.revokeObjectURL(flyer.src)
            setFlyer(null)
            setArriving(null)
          }}
          aria-hidden
        >
          {flyer.kind === 'letter' && <p className="capsule-fly-text">{flyer.text}</p>}
          {flyer.src && <img src={flyer.src} alt="" />}
        </div>
      )}
    </div>
  )
}

function ThingFace({ t }: { t: Thing }) {
  if (t.photo)
    return (
      <figure className="capsule-face photo">
        <Photo id={t.photo} />
        {t.text && <figcaption className="handwritten">{t.text}</figcaption>}
      </figure>
    )
  if (t.sticker)
    return (
      <figure className="capsule-face sticker">
        <img src={keepsakeUrl(t.sticker)} alt={KEEPSAKES[t.sticker]} />
        <figcaption className="handwritten">{t.text || KEEPSAKES[t.sticker]}</figcaption>
      </figure>
    )
  return (
    <div className="capsule-face letter">
      <p className="handwritten">{t.text}</p>
    </div>
  )
}

// ------------------------------------------------------------------ locked: countdown, shake, no peeking

const QUIPS = ['Something rattles in there.', 'No peeking. Someone furry is on guard.', 'Sounds like a letter, maybe two.', 'Patience. It keeps its promise.', 'Shhh. Someone is napping on it.']

function Locked({ m, now }: { m: Memory; now: number }) {
  const reduced = useReducedMotion()
  const left = splitDuration(m.unlockAt! - now)
  const [energy, setEnergy] = useState(0)
  const [x, setX] = useState(0)
  const [quip, setQuip] = useState<string | null>(null)
  const e = useRef(0)
  const raf = useRef(0)
  const drag = useRef<{ x0: number; last: number; dir: number } | null>(null)
  const t0 = useRef(performance.now())

  const loop = () => {
    if (raf.current) return
    const step = () => {
      e.current = Math.max(0, e.current - 0.018)
      setEnergy(e.current)
      if (!drag.current) setX((v) => (Math.abs(v) < 0.5 ? 0 : v * 0.82))
      if (e.current > 0 || drag.current) raf.current = requestAnimationFrame(step)
      else raf.current = 0
    }
    raf.current = requestAnimationFrame(step)
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const rattle = (amount: number) => {
    e.current = Math.min(1, e.current + amount)
    if (e.current > 0.35) setQuip((q) => q ?? QUIPS[Math.floor(Math.random() * QUIPS.length)])
    loop()
  }
  useEffect(() => {
    if (energy === 0 && quip) {
      const id = window.setTimeout(() => setQuip(null), 1800)
      return () => clearTimeout(id)
    }
  }, [energy, quip])

  const shakeButton = () => {
    if (reduced) {
      setQuip(QUIPS[Math.floor(Math.random() * QUIPS.length)])
      return
    }
    // a scripted wobble
    let n = 0
    const wob = () => {
      setX(Math.sin(n * 1.3) * 34 * (1 - n / 16))
      rattle(0.12)
      if (++n < 16) window.setTimeout(wob, 45)
      else setX(0)
    }
    wob()
  }

  const silhouettes = m.things.slice(0, 8)
  const tt = (performance.now() - t0.current) / 1000

  return (
    <div className="capsule locked">
      <div className="capsule-stage-center">
        <div
          className="capsule-shaker"
          style={{ translate: `${x}px 0`, rotate: `${x * 0.18}deg` }}
          onPointerDown={(ev) => {
            if (ev.button !== 0 || reduced) return
            capture(ev)
            drag.current = { x0: ev.clientX - x, last: ev.clientX, dir: 0 }
            loop()
          }}
          onPointerMove={(ev) => {
            const d = drag.current
            if (!d) return
            const nx = Math.max(-70, Math.min(70, (ev.clientX - d.x0) * 0.6))
            const dv = ev.clientX - d.last
            const dir = Math.sign(dv)
            if (dir && dir !== d.dir) {
              rattle(0.16)
              d.dir = dir
            }
            rattle(Math.min(0.05, Math.abs(dv) / 600))
            d.last = ev.clientX
            setX(nx)
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          title="Drag side to side to shake it"
        >
          <div className="capsule-sleeper">
            <Mochi pose={energy > 0.55 ? 'mochi-peek' : 'mochi-sleep'} className="capsule-mochi" />
            {quip && <span className="capsule-bubble">{quip}</span>}
            {!quip && energy === 0 && <span className="capsule-zzz" aria-hidden>z z z</span>}
          </div>
          <Can
            m={m}
            lid="on"
            padlock="shut"
            plate={shortDate(m.unlockAt!)}
            className="closed"
            over={
              <div className="capsule-ghosts" style={{ opacity: Math.min(1, energy * 1.6) }} aria-hidden>
                {silhouettes.map((t, i) => {
                  const jx = Math.sin(tt * 40 + i * 2.1) * energy * 9
                  const jy = Math.cos(tt * 33 + i * 1.7) * energy * 7
                  return (
                    <i
                      key={t.id}
                      className={`capsule-ghost ${t.photo ? 'photo' : t.sticker ? 'sticker' : 'letter'}`}
                      style={{
                        left: `${22 + rand(t.id, 5) * 46}%`,
                        top: `${36 + rand(t.id, 6) * 40}%`,
                        transform: `translate(${jx}px, ${jy}px) rotate(${rand(t.id, 7) * 50 - 25 + jx * 3}deg)`,
                        ...(t.sticker ? { backgroundImage: `url(${keepsakeUrl(t.sticker)})` } : {}),
                      }}
                    />
                  )
                })}
              </div>
            }
          />
        </div>
        <button className="ghost capsule-shake" onClick={shakeButton}>
          <RotateCcw size={15} strokeWidth={2.4} aria-hidden /> Shake it
        </button>
      </div>

      <div className="capsule-info">
        <p className="capsule-locked-title">
          <Lock size={17} strokeWidth={2.5} aria-hidden /> Sealed until {formatDate(m.unlockAt!)}
        </p>
        <div className="capsule-countdown" role="timer" aria-label={`${left.days} days, ${left.hours} hours, ${left.minutes} minutes left`}>
          {(
            [
              ['days', left.days],
              ['hours', left.hours],
              ['min', left.minutes],
              ['sec', left.seconds],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="capsule-unit">
              <div className="capsule-digits">
                {String(v)
                  .padStart(2, '0')
                  .split('')
                  .map((d, i, all) => (
                    <span key={`${all.length - i}-${d}`} className="capsule-digit">
                      {d}
                    </span>
                  ))}
              </div>
              <small>{k}</small>
            </div>
          ))}
        </div>
        <p className="muted">
          Sealed on {formatDate(m.sealedAt!)} with {plural(m.things.length, 'thing')} inside. Opens on {longDate(m.unlockAt!)}.
        </p>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ ready: twist the lid

const TURNS = 1.25

function Ready({ m, onOpen }: { m: Memory; onOpen: () => void }) {
  const reduced = useReducedMotion()
  const [turned, setTurned] = useState(0) // radians, signed
  const [popped, setPopped] = useState(false)
  const drag = useRef<{ cx: number; cy: number; a: number } | null>(null)
  const zone = useRef<HTMLDivElement>(null)
  const lidRef = useRef<HTMLDivElement>(null)
  const full = TURNS * Math.PI * 2
  const hold = useHold(2200, () => pop(), !popped)
  const progress = Math.max(Math.min(1, Math.abs(turned) / full), hold.progress)

  const pop = () => {
    if (popped) return
    setPopped(true)
    window.setTimeout(onOpen, reduced ? 200 : 1100)
  }
  useEffect(() => {
    if (progress >= 1) pop()
  })

  return (
    <div className={`capsule ready ${popped ? 'popped' : ''}`}>
      <div className="capsule-stage-center">
        <h2 className="capsule-time">It's time</h2>
        <p className="muted">
          Sealed on {formatDate(m.sealedAt!)}. Today it opens.
        </p>
        <div
          ref={zone}
          className="capsule-twist"
          onPointerDown={(e) => {
            if (e.button !== 0 || popped) return
            capture(e)
            const r = (lidRef.current ?? zone.current!).getBoundingClientRect()
            const cx = r.left + r.width / 2
            const cy = r.top + r.height * 0.5
            drag.current = { cx, cy, a: Math.atan2(e.clientY - cy, e.clientX - cx) }
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!d || popped) return
            const a = Math.atan2(e.clientY - d.cy, e.clientX - d.cx)
            let da = a - d.a
            if (da > Math.PI) da -= Math.PI * 2
            if (da < -Math.PI) da += Math.PI * 2
            d.a = a
            setTurned((v) => v + da)
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          <div className="capsule-glow" aria-hidden />
          <Can
            m={m}
            lid={popped ? 'off' : 'on'}
            twist={(turned / full) * 160 + hold.progress * 160}
            rise={progress}
            padlock="open"
            plate={shortDate(m.unlockAt!)}
            lidRef={lidRef}
            over={
              <>
                <svg className="capsule-twist-guide" viewBox="0 0 100 40" style={{ opacity: popped ? 0 : 1 }} aria-hidden>
                  <ellipse cx="50" cy="20" rx="46" ry="15" fill="none" stroke="rgba(255,250,245,0.35)" strokeWidth="2" strokeDasharray="3 5" />
                  <ellipse
                    cx="50"
                    cy="20"
                    rx="46"
                    ry="15"
                    fill="none"
                    stroke="#fffaf5"
                    strokeWidth="3"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${progress * 100} 100`}
                  />
                </svg>
                {popped && <Burst colors={[m.color, '#ffd56b', '#fffaf5', '#f4a6b8']} count={18} />}
              </>
            }
          />
        </div>
        <div className="capsule-twist-row">
          <p className="capsule-hint">
            <RotateCcw size={16} strokeWidth={2.4} aria-hidden /> Twist the lid: drag round in a circle
          </p>
          <button className="ghost" disabled={popped} {...hold.handlers}>
            <LockOpen size={15} strokeWidth={2.4} aria-hidden /> Or hold to twist
          </button>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ opened: what was inside

function Opened({ m }: { m: Memory }) {
  // the first time after the twist, everything floats out one by one
  const [fresh] = useState(() => {
    const k = `memory-house:capsule-revealed:${m.id}`
    try {
      if (sessionStorage.getItem(k) === '1') return false
      sessionStorage.setItem(k, '1')
    } catch {
      /* ignore */
    }
    return true
  })
  return (
    <div className={`capsule opened ${fresh ? 'fresh' : ''}`}>
      <aside className="capsule-opened-side">
        <Can m={m} lid="off" padlock="none" plate={shortDate(m.unlockAt!)} className="small" inside={<i className="capsule-light" />} />
        <div className="capsule-banner">
          <Mochi pose="mochi-cheer" className="capsule-banner-mochi" />
          <p>
            <b>It kept its promise.</b> Sealed on {formatDate(m.sealedAt!)}, opened on {formatDate(m.unlockAt!)}.
          </p>
        </div>
      </aside>
      <div className="capsule-gallery">
        {m.things.map((t, i) => (
          <div key={t.id} className={`capsule-card ${t.photo ? 'photo' : t.sticker ? 'sticker' : 'letter'}`} style={{ '--i': i, rotate: `${rand(t.id, 8) * 5 - 2.5}deg` } as CSSProperties}>
            {t.photo ? (
              <figure className="capsule-face photo">
                <Photo id={t.photo} className="capsule-develop" />
                {t.text && <figcaption className="handwritten">{t.text}</figcaption>}
              </figure>
            ) : t.sticker ? (
              <ThingFace t={t} />
            ) : (
              <div className="capsule-letter">
                <i className="capsule-flap" aria-hidden />
                <p className="handwritten">{t.text}</p>
              </div>
            )}
            <time>Put in on {formatDate(t.at)}</time>
          </div>
        ))}
      </div>
    </div>
  )
}

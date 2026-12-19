import { ChevronLeft, ChevronRight, CloudRain, Coffee, Heart, ImagePlus, Moon, PenLine, Sparkles, Sun, X, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { formatDate, type Memory, type Thing } from '../../memories'
import { savePhoto } from '../../photos'
import { useStore } from '../../store'
import { confirmDialog } from '../Confirm'
import { MemoryStage } from './MemoryStage'
import { Mochi, Photo, plural, rand, tintOf, useMediaQuery, useReducedMotion, WARM, capture } from './views/shared'
import './views.css'

// ------------------------------------------------------------------ moods

const MOODS: Record<string, { label: string; Icon: LucideIcon; ink: string }> = {
  sunny: { label: 'Sunny', Icon: Sun, ink: '#d9822b' },
  cosy: { label: 'Cosy', Icon: Coffee, ink: '#a0623a' },
  rainy: { label: 'Rainy', Icon: CloudRain, ink: '#4f7fbf' },
  excited: { label: 'Excited', Icon: Sparkles, ink: '#d0487a' },
  tender: { label: 'Tender', Icon: Heart, ink: '#c2364f' },
  sleepy: { label: 'Sleepy', Icon: Moon, ink: '#6d5bb0' },
}
const MOOD_IDS = Object.keys(MOODS)

const dayDate = (t: number) => new Date(t).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })
const yearOf = (t: number) => new Date(t).getFullYear()

function DateHead({ t, today = false }: { t: number; today?: boolean }) {
  return (
    <time dateTime={new Date(t).toISOString()}>
      {today ? 'Today, ' : ''}
      {dayDate(t)}
      <small>{yearOf(t)}</small>
    </time>
  )
}

type Page = { kind: 'entry'; t: Thing; n: number } | { kind: 'blank'; n: number } | { kind: 'cover' } | { kind: 'end' }

interface Draft {
  text: string
  mood: string | null
  file: File | null
}

const FLIP_MS = 620
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2)

// ------------------------------------------------------------------ the book

/** A hardcover diary: one page per entry, turned by dragging the corner, and a blank page at the end to write on. */
export default function DiaryBook({ m }: { m: Memory }) {
  const entries = useMemo(() => [...m.things].sort((a, b) => a.at - b.at), [m.things])
  const pages: Page[] = useMemo(
    () => [...entries.map((t, i) => ({ kind: 'entry' as const, t, n: i + 1 })), { kind: 'blank' as const, n: entries.length + 1 }],
    [entries],
  )
  const P = pages.length
  const double = useMediaQuery('(min-width: 760px)')
  const reduced = useReducedMotion()
  const spreads = double ? Math.floor(P / 2) + 1 : P
  const last = spreads - 1

  // open on the blank page, ready to write
  const [spreadRaw, setSpread] = useState(last)
  const spread = Math.min(spreadRaw, last)
  const [flip, setFlip] = useState<{ a: number; p: number } | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft>({ text: '', mood: null, file: null })

  const leftOf = (s: number): Page | null => (double ? (s === 0 ? { kind: 'cover' } : pages[2 * s - 1] ?? { kind: 'end' }) : null)
  const rightOf = (s: number): Page => (double ? pages[2 * s] : pages[s]) ?? { kind: 'end' }

  // keep the same page in view when the layout switches between one page and a spread
  const prevDouble = useRef(double)
  useEffect(() => {
    if (prevDouble.current === double) return
    prevDouble.current = double
    setSpread((s) => (double ? Math.floor((s + 1) / 2) : Math.max(0, 2 * s - 1)))
  }, [double])

  // latest values for timers and listeners
  const live = useRef({ spread, last, flip, reduced })
  live.current = { spread, last, flip, reduced }
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  /** Tween the turning leaf from p0 to p1, then settle on spread `to` (or stay, if cancelled). */
  const animate = (a: number, p0: number, p1: number, to: number) => {
    cancelAnimationFrame(raf.current)
    if (live.current.reduced) {
      setFlip(null)
      setSpread(to)
      return
    }
    const dur = FLIP_MS * Math.max(0.35, Math.abs(p1 - p0))
    const t0 = performance.now()
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur)
      if (k >= 1) {
        setSpread(to)
        setFlip(null)
        return
      }
      setFlip({ a, p: p0 + (p1 - p0) * ease(k) })
      raf.current = requestAnimationFrame(step)
    }
    setFlip({ a, p: p0 })
    raf.current = requestAnimationFrame(step)
  }

  const next = () => {
    const { spread: s, last: l, flip: f } = live.current
    if (f || s >= l) return
    animate(s, 0, 1, s + 1)
  }
  const prev = () => {
    const { spread: s, flip: f } = live.current
    if (f || s <= 0) return
    animate(s - 1, 1, 0, s - 1)
  }

  // arrow keys turn pages (but not while writing)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('textarea, input, select, [contenteditable="true"], [role="dialog"] [role="dialog"]')) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight') next()
      else if (e.key === 'ArrowLeft') prev()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  // drag a page corner
  const bookRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ dir: 1 | -1; x0: number; w: number; a: number; moved: boolean; p: number } | null>(null)
  const startDrag = (dir: 1 | -1) => (e: ReactPointerEvent) => {
    const { spread: s, last: l, flip: f } = live.current
    if (f || e.button !== 0) return
    if ((dir === 1 && s >= l) || (dir === -1 && s <= 0)) return
    e.preventDefault()
    capture(e)
    const rect = bookRef.current!.getBoundingClientRect()
    const a = dir === 1 ? s : s - 1
    drag.current = { dir, x0: e.clientX, w: rect.width * (double ? 0.9 : 1.1), a, moved: false, p: dir === 1 ? 0 : 1 }
  }
  const moveDrag = (e: ReactPointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x0
    if (!d.moved && Math.abs(dx) < 6) return
    d.moved = true
    const k = Math.min(1, Math.max(0, (d.dir === 1 ? -dx : dx) / d.w))
    d.p = d.dir === 1 ? k : 1 - k
    if (live.current.reduced) return
    setFlip({ a: d.a, p: d.p })
  }
  const endDrag = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (!d.moved) return d.dir === 1 ? next() : prev()
    const k = d.dir === 1 ? d.p : 1 - d.p
    const done = k > 0.3
    if (d.dir === 1) animate(d.a, d.p, done ? 1 : 0, done ? d.a + 1 : d.a)
    else animate(d.a, d.p, done ? 0 : 1, done ? d.a : d.a + 1)
  }

  // write a new page
  const ink = async () => {
    const text = draft.text.trim()
    if (!text && !draft.file) return
    let photo: string | undefined
    let tint = WARM[Math.floor(Math.random() * WARM.length)]
    try {
      if (draft.file) {
        photo = await savePhoto(draft.file)
        tint = await tintOf(draft.file)
      }
    } catch {
      alert("Sorry, that photo couldn't be read. Try a JPG or PNG.")
      return
    }
    const blankIdx = entries.length
    const id = useStore.getState().addThing(m.id, { text, photo, tint, ...(draft.mood ? { mood: draft.mood } : {}) })
    if (!id) return
    setDraft({ text: '', mood: null, file: null })
    setFresh(id)
    const words = text.split(/\s+/).filter(Boolean).length
    const wait = live.current.reduced ? 300 : Math.min(2600, words * 90) + 700
    // the new blank page is on the other side of this leaf when the entry landed on a right-hand page
    const turn = !double || blankIdx === 2 * live.current.spread
    window.setTimeout(() => {
      setFresh(null)
      if (turn) next()
    }, wait)
  }

  const pageProps = { m, draft, setDraft, ink, fresh, double }
  const L = flip ? leftOf(flip.a) : leftOf(spread)
  const R = flip ? rightOf(flip.a + 1) : rightOf(spread)
  const shade = flip ? Math.sin(flip.p * Math.PI) : 0

  const firstShown = double ? Math.max(1, 2 * spread) : spread + 1
  const lastShown = double ? Math.min(P, 2 * spread + 1) : spread + 1
  const where = firstShown === lastShown ? `Page ${firstShown} of ${P}` : `Pages ${firstShown}–${lastShown} of ${P}`

  return (
    <MemoryStage m={m} meta={plural(entries.length, 'entry', 'entries')}>
      <div className="diary">
        <div
          ref={bookRef}
          className={`diary-book ${double ? 'double' : 'single'}`}
          style={{ '--shade': shade } as CSSProperties}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <div className="diary-block" aria-hidden />
          <div className="diary-pages">
            {L && (
              <section className="diary-page left" aria-label="Left page">
                <PageView page={L} side="left" {...pageProps} />
                {flip && flip.p < 1 && <i className="diary-cast left" style={{ opacity: shade * 0.55 * (1 - flip.p) }} />}
              </section>
            )}
            <section className="diary-page right" aria-label={double ? 'Right page' : 'Page'}>
              <PageView page={R} side="right" {...pageProps} />
              {flip && <i className="diary-cast right" style={{ opacity: shade * 0.6 }} />}
            </section>

            {flip && (
              <div
                className="diary-leaf"
                style={{
                  transform: `rotateY(${flip.p * -180}deg)`,
                  opacity: double ? 1 : 1 - Math.max(0, flip.p - 0.55) / 0.45,
                }}
                aria-hidden
              >
                <div className="diary-face front diary-page right">
                  <PageView page={rightOf(flip.a)} side="right" {...pageProps} still />
                  <i className="diary-gloss" style={{ opacity: flip.p * 0.5 }} />
                </div>
                <div className="diary-face back diary-page left">
                  {double ? <PageView page={leftOf(flip.a + 1)!} side="left" {...pageProps} still /> : <div className="diary-paper-back" />}
                  <i className="diary-gloss" style={{ opacity: (1 - flip.p) * 0.5 }} />
                </div>
              </div>
            )}
          </div>

          <i className="diary-ribbon" aria-hidden />

          {spread > 0 && (
            <>
              <button className="diary-edge prev" aria-label="Previous page" onClick={prev} tabIndex={-1} />
              <span className="diary-corner prev" onPointerDown={startDrag(-1)} aria-hidden />
            </>
          )}
          {spread < last && (
            <>
              <button className="diary-edge next" aria-label="Next page" onClick={next} tabIndex={-1} />
              <span className="diary-corner next" onPointerDown={startDrag(1)} aria-hidden />
            </>
          )}
        </div>

        <nav className="diary-nav" aria-label="Pages">
          <button className="icon-btn" aria-label="Previous page" disabled={spread <= 0 || !!flip} onClick={prev}>
            <ChevronLeft size={18} strokeWidth={2.5} />
          </button>
          <span aria-live="polite">{where}</span>
          <button className="icon-btn" aria-label="Next page" disabled={spread >= last || !!flip} onClick={next}>
            <ChevronRight size={18} strokeWidth={2.5} />
          </button>
        </nav>
      </div>
    </MemoryStage>
  )
}

// ------------------------------------------------------------------ pages

interface PageProps {
  page: Page
  side: 'left' | 'right'
  m: Memory
  draft: Draft
  setDraft: (d: Draft | ((d: Draft) => Draft)) => void
  ink: () => void
  fresh: string | null
  double: boolean
  /** a copy on the turning leaf: looks the same, can't be touched */
  still?: boolean
}

function PageView(props: PageProps) {
  const { page } = props
  if (page.kind === 'cover') return <Endpaper m={props.m} />
  if (page.kind === 'end')
    return (
      <div className="diary-sheet">
        <header className="diary-head" />
        <div className="diary-body diary-lines" />
      </div>
    )
  if (page.kind === 'blank') return <BlankPage {...props} n={page.n} />
  return <EntryPage {...props} t={page.t} n={page.n} />
}

function Endpaper({ m }: { m: Memory }) {
  const n = m.things.length
  return (
    <div className="diary-endpaper">
      <div className="diary-plate">
        <Mochi pose="mochi-peek" className="diary-plate-mochi" />
        <small>This diary is called</small>
        <h3>{m.title}</h3>
        <small>Started {formatDate(m.createdAt)}</small>
        <p>{n ? `${plural(n, 'page')} written so far.` : 'Nothing written yet. The first page is waiting on the right.'}</p>
      </div>
    </div>
  )
}

function MoodStamp({ mood, onClick, label }: { mood?: string; onClick?: () => void; label?: string }) {
  const info = mood ? MOODS[mood] : null
  const Icon = info?.Icon
  const inner = (
    <>
      {Icon ? <Icon size={20} strokeWidth={2.2} aria-hidden /> : <Sparkles size={16} strokeWidth={2} aria-hidden />}
      <span>{info ? info.label : 'mood'}</span>
    </>
  )
  const style = { '--ink-c': info?.ink ?? '#9a8fa8' } as CSSProperties
  if (!onClick)
    return (
      <span className={`diary-stamp ${info ? '' : 'none'}`} style={style}>
        {inner}
      </span>
    )
  return (
    <button className={`diary-stamp ${info ? '' : 'none'}`} style={style} onClick={onClick} aria-label={label ?? `Mood: ${info?.label ?? 'none'}`}>
      {inner}
    </button>
  )
}

function Tape({ tint, seed }: { tint?: string; seed: string }) {
  const a = rand(seed, 1) * 10 - 5
  return (
    <>
      <i className="diary-tape one" style={{ '--tape': tint ?? '#f4a6b8', rotate: `${-32 + a}deg` } as CSSProperties} />
      <i className="diary-tape two" style={{ '--tape': tint ?? '#f4a6b8', rotate: `${28 - a}deg` } as CSSProperties} />
    </>
  )
}

function EntryPage({ m, t, n, fresh, still }: PageProps & { t: Thing; n: number }) {
  const [editing, setEditing] = useState(false)
  const isFresh = fresh === t.id && !still
  const tilt = (rand(t.id) * 6 - 3).toFixed(1)

  const cycleMood = () => {
    const i = t.mood ? MOOD_IDS.indexOf(t.mood) : -1
    useStore.getState().editThing(m.id, t.id, { mood: MOOD_IDS[(i + 1) % MOOD_IDS.length] })
  }
  const tear = async () => {
    const ok = await confirmDialog({ title: 'Tear out this page?', body: `The entry from ${formatDate(t.at)} goes for good.`, yes: 'Tear it out', danger: true })
    if (ok) useStore.getState().removeThing(m.id, t.id)
  }

  const words = t.text.split(/(\s+)/)
  const per = Math.min(90, 2600 / Math.max(1, words.length / 2))

  return (
    <div className="diary-sheet" inert={still || undefined}>
      <header className="diary-head">
        <DateHead t={t.at} />
        <MoodStamp mood={t.mood} onClick={cycleMood} label={`Mood: ${t.mood ? MOODS[t.mood]?.label : 'none'}. Change mood`} />
      </header>
      <div className="diary-body diary-lines">
        {t.photo && (
          <figure className="diary-photo" style={{ rotate: `${tilt}deg` }}>
            <Photo id={t.photo} />
            <Tape tint={t.tint} seed={t.id} />
          </figure>
        )}
        {editing ? (
          <textarea
            className="diary-ink"
            value={t.text}
            autoFocus
            aria-label="Edit entry"
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            onChange={(e) => useStore.getState().editThing(m.id, t.id, { text: e.target.value })}
            onBlur={() => setEditing(false)}
          />
        ) : (
          <p
            className={`diary-words ${isFresh ? 'writing' : ''}`}
            role="button"
            tabIndex={still ? -1 : 0}
            title="Click to edit"
            onClick={() => setEditing(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setEditing(true)
              }
            }}
          >
            {isFresh
              ? words.map((w, i) =>
                  /^\s+$/.test(w) ? (
                    w
                  ) : (
                    <span key={i} style={{ animationDelay: `${(i / 2) * per}ms` }}>
                      {w}
                    </span>
                  ),
                )
              : t.text || <span className="diary-hint">Click to write something here.</span>}
          </p>
        )}
      </div>
      <footer className="diary-foot">{n}</footer>
      <button className="icon-btn small diary-tear" aria-label="Tear out this page" onClick={tear}>
        <X size={12} strokeWidth={3} />
      </button>
    </div>
  )
}

function BlankPage({ draft, setDraft, ink, n, still, m }: PageProps & { n: number }) {
  const [busy, setBusy] = useState(false)
  const preview = useObjectUrl(draft.file)
  const empty = !draft.text.trim() && !draft.file
  const submit = async () => {
    if (empty || busy) return
    setBusy(true)
    try {
      await ink()
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="diary-sheet blank" inert={still || undefined}>
      <header className="diary-head">
        <DateHead t={Date.now()} today />
      </header>
      <div className="diary-moods" role="radiogroup" aria-label="How was today?">
        {MOOD_IDS.map((id) => (
          <button
            key={id}
            role="radio"
            aria-checked={draft.mood === id}
            className={`diary-mood ${draft.mood === id ? 'on' : ''}`}
            style={{ '--ink-c': MOODS[id].ink } as CSSProperties}
            title={MOODS[id].label}
            aria-label={MOODS[id].label}
            onClick={() => setDraft((d) => ({ ...d, mood: d.mood === id ? null : id }))}
          >
            {(() => {
              const Icon = MOODS[id].Icon
              return <Icon size={17} strokeWidth={2.2} aria-hidden />
            })()}
          </button>
        ))}
        <span className="diary-mood-word" style={{ '--ink-c': draft.mood ? MOODS[draft.mood].ink : undefined } as CSSProperties}>
          {draft.mood ? MOODS[draft.mood].label : 'How was today?'}
        </span>
      </div>
      <div className="diary-body diary-lines">
        {preview && (
          <figure className="diary-photo" style={{ rotate: '-2deg' }}>
            <img src={preview} alt="" />
            <Tape seed={m.id + n} tint="#ffd56b" />
            <button className="icon-btn small diary-untape" aria-label="Remove photo" onClick={() => setDraft((d) => ({ ...d, file: null }))}>
              <X size={12} strokeWidth={3} />
            </button>
          </figure>
        )}
        <textarea
          className="diary-ink"
          value={draft.text}
          placeholder={m.things.length ? 'Dear diary, today…' : 'Dear diary, this is the first page…'}
          aria-label="Write today's entry"
          onChange={(e) => setDraft((d) => ({ ...d, text: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit()
          }}
        />
      </div>
      <footer className="diary-tools">
        <label className="chip">
          <ImagePlus size={15} strokeWidth={2} aria-hidden /> {draft.file ? 'Change' : 'Photo'}
          <input type="file" accept="image/*" hidden onChange={(e) => setDraft((d) => ({ ...d, file: e.target.files?.[0] ?? null }))} />
        </label>
        <button className="diary-inkit" disabled={empty || busy} onClick={submit}>
          <PenLine size={16} strokeWidth={2.4} aria-hidden /> {busy ? 'Inking…' : 'Ink it'}
        </button>
      </footer>
    </div>
  )
}

function useObjectUrl(file: File | null) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!file) return setUrl(null)
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url
}

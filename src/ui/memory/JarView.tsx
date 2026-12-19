import { Mic, Pause, Play, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { formatDate, type Memory, type Thing } from '../../memories'
import { mediaUrl, saveMedia } from '../../media'
import { useStore } from '../../store'
import { confirmDialog } from '../Confirm'
import { MemoryStage } from './MemoryStage'
import { Mochi, plural, rand, useReducedMotion, warmOf, WARM } from './views/shared'
import './views.css'

const MAX_FLIES = 40
const TAU = Math.PI * 2
type P = { x: number; y: number }
const lerp = (a: P, b: P, k: number): P => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k })
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
const glowOf = (t: Thing) => t.tint ?? warmOf(t.id)

// ------------------------------------------------------------------ microphone

type VoiceState = 'idle' | 'asking' | 'recording' | 'denied' | 'nomic' | 'unsupported'

/** Records from the microphone and keeps a live input level (0..1) for the glowing ball. */
function useVoice(maxSeconds = 60) {
  const supported = typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia
  const [state, setState] = useState<VoiceState>(supported ? 'idle' : 'unsupported')
  const [seconds, setSeconds] = useState(0)
  const level = useRef(0)
  const rec = useRef<MediaRecorder | null>(null)
  const ctx = useRef<AudioContext | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const raf = useRef(0)
  const done = useRef<((b: Blob | null) => void) | null>(null)
  const busy = useRef(false)

  const cleanup = () => {
    cancelAnimationFrame(raf.current)
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
    void ctx.current?.close().catch(() => {})
    ctx.current = null
    level.current = 0
  }

  const stop = () =>
    new Promise<Blob | null>((ok) => {
      const r = rec.current
      if (!r || r.state === 'inactive') return ok(null)
      done.current = ok
      r.stop()
    })

  const start = async () => {
    if (!supported || busy.current) return false
    busy.current = true
    setState('asking')
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.current = s
      const chunks: Blob[] = []
      const r = new MediaRecorder(s)
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      r.onstop = () => {
        cleanup()
        busy.current = false
        setState('idle')
        done.current?.(chunks.length ? new Blob(chunks, { type: r.mimeType || 'audio/webm' }) : null)
        done.current = null
      }
      rec.current = r
      const ac = new AudioContext()
      ctx.current = ac
      const an = ac.createAnalyser()
      an.fftSize = 512
      ac.createMediaStreamSource(s).connect(an)
      const buf = new Float32Array(an.fftSize)
      const t0 = performance.now()
      let lastSec = -1
      const tick = () => {
        an.getFloatTimeDomainData(buf)
        let sum = 0
        for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i]
        const rms = Math.sqrt(sum / buf.length)
        level.current += (Math.min(1, rms * 5) - level.current) * 0.35
        const sec = (performance.now() - t0) / 1000
        if (Math.floor(sec * 4) !== lastSec) {
          lastSec = Math.floor(sec * 4)
          setSeconds(sec)
        }
        if (sec >= maxSeconds) void stop()
        else raf.current = requestAnimationFrame(tick)
      }
      r.start()
      setSeconds(0)
      setState('recording')
      raf.current = requestAnimationFrame(tick)
      return true
    } catch (e) {
      cleanup()
      busy.current = false
      setState((e as DOMException)?.name === 'NotFoundError' ? 'nomic' : 'denied')
      return false
    }
  }

  useEffect(
    () => () => {
      if (rec.current?.state === 'recording') {
        done.current = null
        rec.current.stop()
      }
      cleanup()
    },
    [],
  )

  const retry = () => supported && setState('idle')

  return { state, seconds, level, start, stop, retry }
}

// ------------------------------------------------------------------ the jar

/** A glass jar of voice notes, each one a firefly. Click one to hear it; hold the button to catch a new one. */
export default function JarView({ m }: { m: Memory }) {
  const reduced = useReducedMotion()
  const voices = m.things.filter((t) => t.audio)
  const flies = useMemo(() => m.things.filter((t) => t.audio).slice(-MAX_FLIES), [m.things])
  const [sel, setSel] = useState<string | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [fresh, setFresh] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const voice = useVoice()

  const boxRef = useRef<HTMLDivElement>(null)
  const ballRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const waveRef = useRef<HTMLCanvasElement>(null)
  const uploadRef = useRef<HTMLLabelElement>(null)
  const els = useRef(new Map<string, HTMLElement>())
  const pos = useRef(new Map<string, P>())
  const motion = useRef(new Map<string, { kind: 'arrive' | 'out' | 'home'; from: P; t0: number; dur: number }>())
  const size = useRef({ w: 300, h: 380 })
  const live = useRef({ flies, hover, reduced, level: voice.level, recording: false })
  live.current = { flies, hover, reduced, level: voice.level, recording: voice.state === 'recording' }

  // playback
  const actx = useRef<AudioContext | null>(null)
  const audio = useRef<HTMLAudioElement | null>(null)
  const analyser = useRef<AnalyserNode | null>(null)
  const playingRef = useRef<string | null>(null)

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ro = new ResizeObserver(() => (size.current = { w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const outSpot = (t: number): P => {
    const { w, h } = size.current
    return { x: w / 2 + Math.sin(t * 1.3) * 5, y: -h * 0.13 + Math.cos(t * 1.1) * 5 }
  }
  const wander = (id: string, t: number): P => {
    const { w, h } = size.current
    const r = (i: number) => rand(id, i)
    const tt = live.current.reduced ? 0 : t
    const x = 0.62 * Math.sin(tt * (0.25 + r(1) * 0.35) + r(5) * TAU) + 0.32 * Math.sin(tt * (0.6 + r(2) * 0.5) + r(6) * TAU)
    const y = 0.6 * Math.sin(tt * (0.2 + r(3) * 0.3) + r(7) * TAU) + 0.32 * Math.cos(tt * (0.5 + r(4) * 0.5) + r(8) * TAU)
    return { x: w * (0.5 + x * 0.3), y: h * (0.64 + y * 0.24) }
  }

  // one loop moves every firefly, the tooltip, the live-level ball and the waveform
  useEffect(() => {
    let raf = 0
    let freq: Uint8Array<ArrayBuffer> | null = null
    const tick = (now: number) => {
      const t = now / 1000
      const L = live.current
      for (const f of L.flies) {
        const el = els.current.get(f.id)
        if (!el) continue
        let p = wander(f.id, t)
        const mo = motion.current.get(f.id)
        if (mo) {
          const k = L.reduced ? 1 : Math.min(1, (now - mo.t0) / mo.dur)
          const to = mo.kind === 'out' ? outSpot(t) : p
          p = lerp(mo.from, to, easeInOut(k))
          if (k >= 1 && mo.kind !== 'out') motion.current.delete(f.id)
        }
        pos.current.set(f.id, p)
        el.style.transform = `translate(${p.x}px, ${p.y}px)`
      }
      const tip = tipRef.current
      if (tip && L.hover) {
        const p = pos.current.get(L.hover)
        if (p) tip.style.transform = `translate(${p.x}px, ${p.y - 22}px) translate(-50%, -100%)`
      }
      const ball = ballRef.current
      if (ball) ball.style.transform = `scale(${L.recording ? 0.55 + L.level.current * 1.5 : 0.2})`

      const cv = waveRef.current
      if (cv) {
        const g = cv.getContext('2d')!
        const S = cv.width
        g.clearRect(0, 0, S, S)
        const an = analyser.current
        const id = playingRef.current
        const p = id ? pos.current.get(id) : null
        if (an && id && p) {
          cv.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`
          if (!freq || freq.length !== an.frequencyBinCount) freq = new Uint8Array(an.frequencyBinCount)
          an.getByteFrequencyData(freq)
          const glow = glowOf(L.flies.find((f) => f.id === id) ?? ({ id } as Thing))
          const bars = 44
          const c = S / 2
          const r0 = S * 0.17
          g.lineCap = 'round'
          g.lineWidth = S * 0.018
          g.strokeStyle = glow
          g.shadowColor = glow
          g.shadowBlur = S * 0.05
          // overall loudness from the voice range, so the whole ring breathes with the recording
          let sum = 0
          const span = Math.max(8, Math.floor(freq.length * 0.45))
          for (let i = 0; i < span; i++) sum += freq[i] / 255
          const loud = Math.min(1, (sum / span) * 2.2)
          for (let i = 0; i < bars; i++) {
            // fold the spectrum so low and high bins sit side by side all the way round
            const k = i < bars / 2 ? i : bars - 1 - i
            const v = freq[Math.floor((k / (bars / 2)) * span)] / 255
            const a = (i / bars) * TAU - Math.PI / 2
            const len = S * 0.025 + (v * 0.55 + loud * 0.45 * (0.6 + 0.4 * Math.sin(i * 1.7 + t * 7))) * S * 0.2
            g.beginPath()
            g.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0)
            g.lineTo(c + Math.cos(a) * (r0 + len), c + Math.sin(a) * (r0 + len))
            g.stroke()
          }
          const el = els.current.get(id)
          if (el) el.style.setProperty('--pulse', String(1 + loud * 0.9))
        }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(
    () => () => {
      audio.current?.pause()
      void actx.current?.close().catch(() => {})
    },
    [],
  )

  /** Where an element is, in jar coordinates (for things flying in from the buttons). */
  const fromEl = (el: Element | null): P => {
    const box = boxRef.current?.getBoundingClientRect()
    const r = el?.getBoundingClientRect()
    if (!box || !r) return { x: size.current.w / 2, y: size.current.h * 1.2 }
    return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top }
  }

  const finishPlay = () => {
    const id = playingRef.current
    if (!id) return
    playingRef.current = null
    analyser.current = null
    audio.current = null
    setPlaying(null)
    els.current.get(id)?.style.removeProperty('--pulse')
    motion.current.set(id, { kind: 'home', from: pos.current.get(id) ?? outSpot(performance.now() / 1000), t0: performance.now(), dur: 1200 })
  }
  const stopPlay = () => {
    audio.current?.pause()
    finishPlay()
  }

  const play = async (t: Thing) => {
    if (playingRef.current === t.id) return stopPlay()
    stopPlay()
    setSel(t.id)
    setFresh(null)
    const url = t.audio ? await mediaUrl(t.audio) : null
    if (!url) {
      setNote("That voice note couldn't be found on this device.")
      return
    }
    try {
      const a = new Audio(url)
      const ctx = (actx.current ??= new AudioContext())
      await ctx.resume()
      const an = ctx.createAnalyser()
      an.fftSize = 128
      an.smoothingTimeConstant = 0.75
      ctx.createMediaElementSource(a).connect(an)
      an.connect(ctx.destination)
      audio.current = a
      analyser.current = an
      playingRef.current = t.id
      setPlaying(t.id)
      motion.current.set(t.id, { kind: 'out', from: pos.current.get(t.id) ?? wander(t.id, performance.now() / 1000), t0: performance.now(), dur: 750 })
      a.onended = () => audio.current === a && finishPlay()
      await a.play()
    } catch {
      finishPlay()
      setNote("That voice note couldn't be played.")
    }
  }

  /** A new voice lands: save it and let its firefly fly in from `from`. */
  const keep = async (blob: Blob, from: P, text = '') => {
    try {
      const id = await saveMedia(blob, 'aud')
      const tint = WARM[Math.floor(Math.random() * WARM.length)]
      const tid = useStore.getState().addThing(m.id, { text, audio: id, tint })
      if (!tid) return
      motion.current.set(tid, { kind: 'arrive', from, t0: performance.now(), dur: 1500 })
      setSel(tid)
      setFresh(tid)
    } catch {
      setNote("Sorry, that voice note couldn't be saved.")
    }
  }

  // record: hold like a walkie-talkie, or tap to start and tap again to stop
  const pressed = useRef(0)
  const finishRecording = async () => {
    const from = fromEl(ballRef.current)
    const blob = await voice.stop()
    if (!blob || blob.size < 800) {
      setNote('That was too short to keep. Hold a little longer.')
      return
    }
    await keep(blob, from)
  }
  const recDown = async (e: ReactPointerEvent) => {
    if (e.button !== 0) return
    e.preventDefault()
    setNote(null)
    if (voice.state === 'recording') return void finishRecording()
    pressed.current = performance.now()
    stopPlay()
    await voice.start()
  }
  const recUp = () => {
    if (voice.state === 'recording' && pressed.current && performance.now() - pressed.current > 450) void finishRecording()
    pressed.current = 0
  }
  const recKey = async (e: ReactKeyboardEvent) => {
    if (e.key !== ' ' && e.key !== 'Enter') return
    e.preventDefault()
    if (e.repeat) return
    setNote(null)
    if (voice.state === 'recording') return void finishRecording()
    pressed.current = 0
    stopPlay()
    await voice.start()
  }

  const upload = async (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('audio/') && !/\.(mp3|m4a|wav|ogg|webm|aac|flac)$/i.test(file.name)) {
      setNote('That doesn’t look like a sound file. Try an MP3, M4A or WAV.')
      return
    }
    setNote(null)
    await keep(file, fromEl(uploadRef.current), file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60))
  }

  const letGo = async (t: Thing) => {
    const ok = await confirmDialog({ title: 'Let this firefly go?', body: 'The voice note is deleted for good.', yes: 'Let it go', danger: true })
    if (!ok) return
    if (playingRef.current === t.id) stopPlay()
    setSel(null)
    useStore.getState().removeThing(m.id, t.id)
  }

  const selected = flies.find((f) => f.id === sel) ?? null
  const hovered = flies.find((f) => f.id === hover) ?? null
  const recording = voice.state === 'recording'
  const n = voices.length

  return (
    <MemoryStage m={m} meta={plural(n, 'voice')}>
      <div className="jar">
        <div className={`jar-night ${recording ? 'listening' : ''}`}>
          <i className="jar-stars" aria-hidden />
          <div ref={boxRef} className="jar-box" style={{ '--warmth': Math.min(1, flies.length / 10) } as CSSProperties}>
            <JarGlass color={m.color} />
            <canvas ref={waveRef} className="jar-wave" width={440} height={440} aria-hidden />
            {flies.map((t) => (
              <button
                key={t.id}
                ref={(el) => {
                  if (el) els.current.set(t.id, el)
                  else els.current.delete(t.id)
                }}
                className={`jar-fly ${playing === t.id ? 'playing' : ''} ${sel === t.id ? 'sel' : ''}`}
                style={{ '--glow': glowOf(t), '--blink': `${2.4 + rand(t.id, 9) * 2.6}s`, '--delay': `${-rand(t.id, 10) * 4}s` } as CSSProperties}
                aria-label={`${playing === t.id ? 'Stop' : 'Play'} voice note${t.text ? `: ${t.text}` : ''}, ${formatDate(t.at)}`}
                onClick={() => void play(t)}
                onPointerEnter={() => setHover(t.id)}
                onPointerLeave={() => setHover((h) => (h === t.id ? null : h))}
                onFocus={() => setHover(t.id)}
                onBlur={() => setHover((h) => (h === t.id ? null : h))}
              >
                <i />
              </button>
            ))}
            {hovered && playing !== hovered.id && (
              <div ref={tipRef} className="jar-tip handwritten" aria-hidden>
                {hovered.text || formatDate(hovered.at)}
              </div>
            )}
            {!flies.length && (
              <p className="jar-empty">
                No fireflies yet.
                <span>Catch a voice: a laugh, a goodnight, a song.</span>
              </p>
            )}
          </div>
          <i className="jar-table" aria-hidden />

          <div className="jar-bar">
            {selected ? (
              <div className="jar-tag" style={{ '--glow': glowOf(selected) } as CSSProperties}>
                <button className="jar-tag-play" aria-label={playing === selected.id ? 'Stop' : 'Play'} onClick={() => void play(selected)}>
                  {playing === selected.id ? <Pause size={18} strokeWidth={2.6} /> : <Play size={18} strokeWidth={2.6} />}
                </button>
                <div className="jar-tag-words">
                  <input
                    className="handwritten"
                    value={selected.text}
                    maxLength={80}
                    autoFocus={fresh === selected.id}
                    placeholder="Whose voice is this?"
                    aria-label="Caption"
                    onChange={(e) => useStore.getState().editThing(m.id, selected.id, { text: e.target.value })}
                    onKeyDown={(e) => e.key === 'Enter' && setSel(null)}
                  />
                  <small>Caught on {formatDate(selected.at)}</small>
                </div>
                <button className="link danger" onClick={() => void letGo(selected)}>
                  Let it go
                </button>
                <button className="icon-btn small" aria-label="Done" onClick={() => setSel(null)}>
                  <X size={12} strokeWidth={3} />
                </button>
              </div>
            ) : voice.state === 'denied' || voice.state === 'nomic' || voice.state === 'unsupported' ? (
              <div className="jar-denied" role="status">
                <Mochi pose="mochi-peek" className="jar-denied-mochi" />
                <p>
                  <b>{voice.state === 'nomic' ? 'No microphone found.' : voice.state === 'unsupported' ? "This browser can't record here." : "Mochi can't hear you yet."}</b>{' '}
                  {voice.state === 'denied' ? 'Allow the microphone for this site in your browser, then try again. ' : ''}You can upload a voice note instead.
                </p>
                <div className="jar-denied-actions">
                  <UploadButton ref={uploadRef} onFile={upload} />
                  {voice.state !== 'unsupported' && (
                    <button className="link" onClick={voice.retry}>
                      Try again
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="jar-controls">
                <UploadButton ref={uploadRef} onFile={upload} />
                <div className="jar-rec">
                  <div ref={ballRef} className={`jar-ball ${recording ? 'on' : ''}`} aria-hidden />
                  <button
                    className={`jar-rec-btn ${recording ? 'on' : ''}`}
                    aria-pressed={recording}
                    aria-label={recording ? 'Stop recording' : 'Record a voice note: hold, or press to start and again to stop'}
                    onPointerDown={recDown}
                    onPointerUp={recUp}
                    onPointerCancel={recUp}
                    onKeyDown={recKey}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <Mic size={28} strokeWidth={2.4} aria-hidden />
                  </button>
                </div>
                <div className="jar-rec-label" aria-live="polite">
                  {recording ? (
                    <>
                      <b>
                        <i className="jar-dot" /> {`0:${String(Math.floor(voice.seconds)).padStart(2, '0')}`}
                      </b>
                      <span>{pressed.current ? 'Let go to keep it' : 'Tap to stop'}</span>
                    </>
                  ) : voice.state === 'asking' ? (
                    <span>Waiting for the microphone…</span>
                  ) : (
                    <>
                      <b>Hold to record</b>
                      <span>or tap to start and stop</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          {note && (
            <p className="jar-note" role="status">
              {note}
              <button className="icon-btn small" aria-label="Dismiss" onClick={() => setNote(null)}>
                <X size={12} strokeWidth={3} />
              </button>
            </p>
          )}
        </div>
      </div>
    </MemoryStage>
  )
}

function UploadButton({ ref, onFile }: { ref: React.Ref<HTMLLabelElement>; onFile: (f?: File) => void }) {
  return (
    <label
      ref={ref}
      className="jar-upload"
      tabIndex={0}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), (e.currentTarget.querySelector('input') as HTMLInputElement).click())}
    >
      <Upload size={16} strokeWidth={2.4} aria-hidden /> Upload a voice note
      <input
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          onFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </label>
  )
}

/** The glass jar, cork and ribbon. */
function JarGlass({ color }: { color: string }) {
  return (
    <svg className="jar-glass" viewBox="0 0 340 420" aria-hidden>
      <defs>
        <radialGradient id="jar-warm" cx="50%" cy="62%" r="55%">
          <stop offset="0" stopColor="#ffd56b" stopOpacity="0.42" />
          <stop offset="1" stopColor="#ffd56b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="jar-cork" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d8ab7c" />
          <stop offset="1" stopColor="#a8784c" />
        </linearGradient>
      </defs>
      {/* glass body */}
      <path
        className="jar-body"
        d="M104,74 C104,98 42,108 42,164 L42,368 Q42,404 78,404 L262,404 Q298,404 298,368 L298,164 C298,108 236,98 236,74 Z"
      />
      <ellipse className="jar-warmth" cx="170" cy="262" rx="122" ry="132" fill="url(#jar-warm)" />
      <path className="jar-shine" d="M66,180 C62,230 62,300 70,360" />
      <path className="jar-shine thin" d="M84,150 C80,160 78,170 77,182" />
      <path className="jar-shine thin" d="M276,200 C280,240 280,280 276,320" />
      <ellipse cx="170" cy="404" rx="128" ry="8" fill="rgba(255,255,255,0.08)" />
      {/* neck and lip */}
      <rect x="98" y="62" width="144" height="18" rx="7" className="jar-lip" />
      {/* cork */}
      <path d="M112,64 L116,22 Q118,14 128,14 L212,14 Q222,14 224,22 L228,64 Z" fill="url(#jar-cork)" stroke="#3a2a4a" strokeWidth="3" strokeLinejoin="round" />
      {[[134, 30], [158, 46], [190, 26], [206, 50], [176, 36], [142, 52]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="2.4" fill="rgba(90,55,25,0.45)" />
      ))}
      {/* ribbon */}
      <path d="M100,80 Q170,96 240,80 L240,92 Q170,108 100,92 Z" fill={color} stroke="#3a2a4a" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M214,92 l-14,34 l10,-4 l6,10 l6,-36 Z M222,92 l18,30 l4,-10 l10,2 l-22,-26 Z" fill={color} stroke="#3a2a4a" strokeWidth="2.5" strokeLinejoin="round" />
      <circle cx="218" cy="94" r="7" fill={color} stroke="#3a2a4a" strokeWidth="2.5" />
    </svg>
  )
}

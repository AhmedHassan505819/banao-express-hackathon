import { ArrowLeft, Camera, Images, Mic, PenLine, RotateCcw, Smile, Square, Sticker, SwitchCamera, X } from 'lucide-react'
import { sfx } from '../../../sound/sfx'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { KEEPSAKES, keepsakeUrl, type KeepsakeId, type Thing } from '../../../memories'
import { dominantColor, saveMedia, useRecorder, videoPoster } from '../../../media'
import { savePhoto } from '../../../photos'
import { useEscape } from './useEscape'

type Mode = 'menu' | 'camera' | 'file' | 'voice' | 'note' | 'keepsake'
type Draft =
  | { kind: 'photo'; blob: Blob; url: string }
  | { kind: 'video'; blob: Blob; url: string }
  | { kind: 'audio'; blob: Blob; url: string }
  | { kind: 'sticker'; id: KeepsakeId }
  | null

export type NewThing = Omit<Thing, 'id' | 'at'>

export type Facing = 'user' | 'environment'
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

const MAX_VIDEO = 60 * 1024 * 1024

/** "Add to the box": take a photo, pick one, record your voice, write a note or choose a little keepsake. */
export function AddSheet({ onAdd, onClose }: { onAdd: (t: NewThing) => void; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>('menu')
  const [facing, setFacing] = useState<Facing>('environment')
  const [draft, setDraftRaw] = useState<Draft>(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const audioInput = useRef<HTMLInputElement>(null)

  const setDraft = (d: Draft) =>
    setDraftRaw((old) => {
      if (old && 'url' in old) URL.revokeObjectURL(old.url)
      return d
    })
  const draftRef = useRef(draft)
  draftRef.current = draft
  useEffect(() => () => void (draftRef.current && 'url' in draftRef.current && URL.revokeObjectURL(draftRef.current.url)), [])

  const back = () => {
    setDraft(null)
    setError('')
    setMode('menu')
  }
  useEscape(() => (mode === 'menu' ? onClose() : back()))

  const pickFile = (accept: 'media' | 'audio') => (accept === 'media' ? fileInput : audioInput).current?.click()
  const onFile = (f: File | undefined) => {
    if (!f) return
    setError('')
    if (f.type.startsWith('video/')) {
      if (f.size > MAX_VIDEO) return setError('That video is over 60 MB. A shorter clip will fit.')
      setDraft({ kind: 'video', blob: f, url: URL.createObjectURL(f) })
      setMode('file')
    } else if (f.type.startsWith('audio/')) {
      setDraft({ kind: 'audio', blob: f, url: URL.createObjectURL(f) })
      setMode('voice')
    } else if (f.type.startsWith('image/')) {
      setDraft({ kind: 'photo', blob: f, url: URL.createObjectURL(f) })
      setMode('file')
    } else setError("That file can't go in the box. Try a photo, a video or a sound.")
  }

  const ready = mode === 'note' ? !!text.trim() : !!draft
  const submit = async () => {
    if (!ready || busy) return
    setBusy(true)
    setError('')
    try {
      const t: NewThing = { text: text.trim() }
      if (draft?.kind === 'photo') {
        const file = draft.blob instanceof File ? draft.blob : new File([draft.blob], 'photo.jpg', { type: draft.blob.type || 'image/jpeg' })
        t.photo = await savePhoto(file)
        t.tint = await dominantColor(draft.blob).catch(() => undefined)
      } else if (draft?.kind === 'video') {
        t.video = await saveMedia(draft.blob, 'vid')
        try {
          const poster = await videoPoster(draft.blob)
          t.photo = await savePhoto(new File([poster], 'poster.jpg', { type: 'image/jpeg' }))
          t.tint = await dominantColor(poster)
        } catch {
          // no poster frame: the film strip falls back to a tinted frame
        }
      } else if (draft?.kind === 'audio') {
        t.audio = await saveMedia(draft.blob, 'aud')
      } else if (draft?.kind === 'sticker') {
        t.sticker = draft.id
      }
      onAdd(t)
    } catch {
      setError("Couldn't keep that one. Try another?")
      setBusy(false)
    }
  }

  const caption = (placeholder: string) => (
    <label className="box-caption">
      <span>A few words</span>
      <input className="handwritten" value={text} maxLength={120} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void submit()} />
    </label>
  )

  const drop = (
    <button className="box-drop" disabled={!ready || busy} onClick={() => void submit()}>
      {busy ? 'Keeping it…' : 'Drop it in'}
    </button>
  )

  let body: ReactNode
  if (mode === 'menu') {
    body = (
      <div className="box-options">
        <Option icon={<Camera size={22} />} title="Take a photo" sub="Snap it now" onClick={() => (setFacing('environment'), setMode('camera'))} />
        <Option icon={<Smile size={22} />} title="Take a selfie" sub="Turn the camera on you" onClick={() => (setFacing('user'), setMode('camera'))} />
        <Option icon={<Images size={22} />} title="Photo or video" sub="From your device" onClick={() => pickFile('media')} />
        <Option icon={<Mic size={22} />} title="Voice note" sub="Say it out loud" onClick={() => setMode('voice')} />
        <Option icon={<PenLine size={22} />} title="Write a note" sub="In your own hand" onClick={() => setMode('note')} />
        <Option icon={<Sticker size={22} />} title="A keepsake" sub="Tickets, shells, roses" onClick={() => setMode('keepsake')} />
      </div>
    )
  } else if (mode === 'camera') {
    body = draft?.kind === 'photo' ? (
      <>
        <div className="box-finder">
          <img src={draft.url} alt="" />
        </div>
        {caption('Who, where, when')}
        <div className="box-row">
          <button className="ghost" onClick={() => setDraft(null)}>
            <RotateCcw size={16} /> Retake
          </button>
          {drop}
        </div>
      </>
    ) : (
      <CameraShot facing={facing} onFlip={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} onShot={(blob) => setDraft({ kind: 'photo', blob, url: URL.createObjectURL(blob) })} onFallback={() => pickFile('media')} />
    )
  } else if (mode === 'file') {
    body = draft && 'url' in draft && (
      <>
        <div className="box-finder">{draft.kind === 'video' ? <video src={draft.url} muted autoPlay loop playsInline /> : <img src={draft.url} alt="" />}</div>
        {caption(draft.kind === 'video' ? 'What happened here' : 'Who, where, when')}
        <div className="box-row">
          <button className="ghost" onClick={() => pickFile('media')}>
            Pick another
          </button>
          {drop}
        </div>
      </>
    )
  } else if (mode === 'voice') {
    body = (
      <>
        {draft?.kind === 'audio' ? (
          <div className="box-voice">
            <audio src={draft.url} controls />
            <button className="link" onClick={() => setDraft(null)}>
              Record again
            </button>
          </div>
        ) : (
          <Recorder onDone={(blob) => setDraft({ kind: 'audio', blob, url: URL.createObjectURL(blob) })} onPickFile={() => pickFile('audio')} />
        )}
        {caption('Label the tape')}
        <div className="box-row end">{drop}</div>
      </>
    )
  } else if (mode === 'note') {
    body = (
      <>
        <textarea className="box-note-input handwritten" value={text} autoFocus rows={6} maxLength={600} placeholder="Write it down before you forget…" onChange={(e) => setText(e.target.value)} aria-label="Your note" />
        <div className="box-row end">{drop}</div>
      </>
    )
  } else {
    body = (
      <>
        <div className="box-keepsakes">
          {(Object.keys(KEEPSAKES) as KeepsakeId[]).map((k) => (
            <button key={k} className={draft?.kind === 'sticker' && draft.id === k ? 'on' : ''} onClick={() => setDraft({ kind: 'sticker', id: k })} aria-label={KEEPSAKES[k]} title={KEEPSAKES[k]}>
              <img src={keepsakeUrl(k)} alt="" loading="lazy" draggable={false} />
            </button>
          ))}
        </div>
        {caption(draft?.kind === 'sticker' ? `About the ${KEEPSAKES[draft.id].toLowerCase()}` : 'Why you kept it')}
        <div className="box-row end">{drop}</div>
      </>
    )
  }

  const titles: Record<Mode, string> = {
    menu: 'Add to the box',
    camera: facing === 'user' ? 'Take a selfie' : 'Take a photo',
    file: draft?.kind === 'video' ? 'A video' : 'A photo',
    voice: 'Voice note',
    note: 'Write a note',
    keepsake: 'Pick a keepsake',
  }

  return (
    <div className="box-sheet-back" onClick={onClose}>
      <section className="box-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={titles[mode]}>
        <header className="box-sheet-head">
          {mode !== 'menu' && (
            <button className="icon-btn" onClick={back} aria-label="Back">
              <ArrowLeft size={16} strokeWidth={2.5} />
            </button>
          )}
          <h3>{titles[mode]}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} strokeWidth={2.5} />
          </button>
        </header>
        {body}
        {error && (
          <p className="box-error" role="alert">
            {error}
          </p>
        )}
        <input ref={fileInput} type="file" accept="image/*,video/*" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ''))} />
        <input ref={audioInput} type="file" accept="audio/*" hidden onChange={(e) => (onFile(e.target.files?.[0]), (e.target.value = ''))} />
      </section>
    </div>
  )
}

export function Option({ icon, title, sub, onClick, wide }: { icon: ReactNode; title: string; sub: string; onClick: () => void; wide?: boolean }) {
  return (
    <button className={`box-option${wide ? ' wide' : ''}`} onClick={onClick}>
      <span className="box-option-icon">{icon}</span>
      <b>{title}</b>
      <small>{sub}</small>
    </button>
  )
}

/**
 * Live camera in an instant-photo frame. Stops the camera as soon as it closes.
 * `facing` picks the back camera or the selfie one; a front camera is shown and kept mirrored,
 * the way you see yourself. The flip button only shows when there is a second camera to flip to.
 */
export function CameraShot({ facing, onFlip, onShot, onFallback }: { facing: Facing; onFlip: () => void; onShot: (b: Blob) => void; onFallback: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [state, setState] = useState<'starting' | 'live' | 'denied'>('starting')
  const [flash, setFlash] = useState(0)
  const [mirror, setMirror] = useState(facing === 'user')
  const [canFlip, setCanFlip] = useState(TOUCH)

  useEffect(() => {
    let live = true
    if (!navigator.mediaDevices?.getUserMedia) {
      setState('denied')
      return
    }
    setState('starting')
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop())
        stream.current = s
        // a laptop webcam often doesn't say which way it faces: it faces you
        const said = s.getVideoTracks()[0]?.getSettings().facingMode
        setMirror(said ? said === 'user' : facing === 'user' || !TOUCH)
        void navigator.mediaDevices
          .enumerateDevices?.()
          .then((d) => live && setCanFlip(d.filter((x) => x.kind === 'videoinput').length > 1))
          .catch(() => undefined)
        const v = video.current
        if (v) {
          v.srcObject = s
          void v.play().catch(() => undefined)
        }
        setState('live')
      })
      .catch(() => live && setState('denied'))
    return () => {
      live = false
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
  }, [facing])

  const shoot = () => {
    const v = video.current
    if (!v || !v.videoWidth) return
    sfx.shutter()
    const side = Math.min(v.videoWidth, v.videoHeight)
    const c = document.createElement('canvas')
    c.width = c.height = Math.min(1200, side)
    const g = c.getContext('2d')!
    if (mirror) g.setTransform(-1, 0, 0, 1, c.width, 0)
    g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, c.width, c.height)
    setFlash((f) => f + 1)
    c.toBlob(
      (b) => {
        if (!b) return
        window.setTimeout(() => {
          stream.current?.getTracks().forEach((t) => t.stop())
          stream.current = null
          onShot(b)
        }, 220)
      },
      'image/jpeg',
      0.88,
    )
  }

  if (state === 'denied')
    return (
      <div className="box-denied">
        <p>The camera isn't available here. You can pick a photo you already have instead.</p>
        <button onClick={onFallback}>Choose a photo</button>
      </div>
    )

  return (
    <>
      <div className="box-finder live">
        <video ref={video} muted playsInline style={mirror ? { transform: 'scaleX(-1)' } : undefined} />
        {state === 'starting' && <span className="box-finder-wait">Waking the camera…</span>}
        {flash > 0 && <span key={flash} className="box-flash" />}
      </div>
      <div className="box-row box-cam-row">
        <span />
        <button className="box-shutter" onClick={shoot} disabled={state !== 'live'} aria-label={facing === 'user' ? 'Take the selfie' : 'Take the photo'} />
        {canFlip ? (
          <button className="ghost box-flip" onClick={onFlip} disabled={state === 'starting'} aria-label={facing === 'user' ? 'Use the back camera' : 'Turn the camera on you'}>
            <SwitchCamera size={18} /> {facing === 'user' ? 'Back camera' : 'Selfie'}
          </button>
        ) : (
          <span />
        )}
      </div>
    </>
  )
}

/** A big record button with a timer; falls back to choosing an audio file. */
function Recorder({ onDone, onPickFile }: { onDone: (b: Blob) => void; onPickFile: () => void }) {
  const rec = useRecorder(60)
  const recording = rec.state === 'recording'
  const toggle = async () => {
    if (!recording) return rec.start()
    const blob = await rec.stop()
    if (blob) onDone(blob)
  }
  const s = Math.floor(rec.seconds)
  return (
    <div className="box-voice">
      <button className={`box-rec${recording ? ' on' : ''}`} onClick={() => void toggle()} aria-label={recording ? 'Stop recording' : 'Start recording'}>
        {recording ? <Square size={22} fill="currentColor" /> : <Mic size={26} />}
      </button>
      <span className="box-rec-time" aria-live="polite">
        {recording ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} / 1:00` : rec.state === 'denied' ? "The microphone isn't available here." : 'Tap to record, up to a minute.'}
      </span>
      <button className="link" onClick={onPickFile}>
        Or choose a sound file
      </button>
    </div>
  )
}

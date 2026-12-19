import { Pause, Play } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { formatDate, keepsakeUrl, shapeOf, type Memory, type Thing } from '../../../memories'
import { useMediaUrl } from '../../../media'
import { usePhotoUrl } from '../../../photos'
import { useStore } from '../../../store'
import { confirmDialog } from '../../Confirm'
import { hash, paperOf, pastelOf } from './textures'
import { useEscape } from './useEscape'

/** A thing taken out of the box and held up close. */
export function Lightbox({ m, t, onClose }: { m: Memory; t: Thing; onClose: () => void }) {
  const shape = shapeOf(t)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(t.text)
  useEscape(() => (editing ? setEditing(false) : onClose()))

  const save = () => {
    useStore.getState().editThing(m.id, t.id, { text: text.trim() })
    setEditing(false)
  }
  const takeOut = async () => {
    const ok = await confirmDialog({ title: 'Take it out of the box?', body: "It's gone for good once it's out.", yes: 'Take it out', danger: true })
    if (!ok) return
    onClose()
    useStore.getState().removeThing(m.id, t.id)
  }

  const words = editing ? (
    <div className="box-edit">
      <textarea className="handwritten" value={text} autoFocus rows={shape === 'note' ? 6 : 3} maxLength={600} onChange={(e) => setText(e.target.value)} aria-label="Words" />
      <div className="box-edit-row">
        <button className="ghost" onClick={() => (setText(t.text), setEditing(false))}>
          Cancel
        </button>
        <button onClick={save}>Save</button>
      </div>
    </div>
  ) : (
    t.text && <figcaption className="handwritten">{t.text}</figcaption>
  )

  return (
    <div className="box-light" onClick={onClose}>
      <div className="box-light-inner" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="A closer look">
        <figure className={`box-card is-${shape}`} style={{ '--paper-c': paperOf(t.id), '--tint': t.tint ?? pastelOf(t.id) } as React.CSSProperties}>
          {shape === 'polaroid' && <Picture id={t.photo!} />}
          {shape === 'film' && <Film t={t} />}
          {shape === 'cassette' && <Tape t={t} />}
          {shape === 'sticker' && <img className="box-card-sticker" src={keepsakeUrl(t.sticker!)} alt="" draggable={false} />}
          {words}
          <time>{formatDate(t.at)}</time>
        </figure>
        <div className="box-light-actions">
          <button className="ghost danger" onClick={takeOut}>
            Take it out
          </button>
          {!editing && (
            <button className="ghost" onClick={() => setEditing(true)}>
              Edit words
            </button>
          )}
          <button onClick={onClose} autoFocus>
            Put it back
          </button>
        </div>
      </div>
    </div>
  )
}

function Picture({ id }: { id: string }) {
  const url = usePhotoUrl(id)
  return url ? <img className="box-card-photo" src={url} alt="" draggable={false} /> : <div className="box-card-photo box-wait" />
}

function Film({ t }: { t: Thing }) {
  const url = useMediaUrl(t.video)
  const poster = usePhotoUrl(t.photo)
  return (
    <div className="box-card-film">
      {url ? <video src={url} poster={poster ?? undefined} controls autoPlay playsInline /> : <div className="box-wait" />}
    </div>
  )
}

/** A voice note: play / pause, and a waveform that fills as it plays. */
function Tape({ t }: { t: Thing }) {
  const url = useMediaUrl(t.audio)
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [dur, setDur] = useState(0)
  const bars = useMemo(() => Array.from({ length: 36 }, (_, i) => 0.25 + ((hash(`${t.id}:${i}`) % 100) / 100) * 0.75 * Math.sin((i / 35) * Math.PI) ** 0.4), [t.id])
  const toggle = () => {
    const a = audio.current
    if (!a) return
    if (a.paused) void a.play()
    else a.pause()
  }
  const fmt = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00')
  const p = dur ? pos / dur : 0
  return (
    <div className="box-tape">
      {url && (
        <audio
          ref={audio}
          src={url}
          autoPlay
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
          onDurationChange={(e) => setDur(e.currentTarget.duration)}
        />
      )}
      <button className="box-tape-play" onClick={toggle} disabled={!url} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause size={22} strokeWidth={2.5} /> : <Play size={22} strokeWidth={2.5} />}
      </button>
      <div
        className="box-wave"
        role="slider"
        aria-label="Position"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur || 0)}
        aria-valuenow={Math.round(pos)}
        tabIndex={0}
        onPointerDown={(e) => {
          const a = audio.current
          if (!a || !dur || !Number.isFinite(dur)) return
          const r = e.currentTarget.getBoundingClientRect()
          a.currentTime = ((e.clientX - r.left) / r.width) * dur
        }}
      >
        {bars.map((h, i) => (
          <span key={i} className={i / bars.length < p ? 'on' : ''} style={{ height: `${h * 100}%` }} />
        ))}
      </div>
      <span className="box-tape-time">{fmt(playing || pos ? pos : dur)}</span>
    </div>
  )
}

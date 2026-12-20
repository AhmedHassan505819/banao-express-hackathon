import { ImagePlus, Lock, Package, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useState, type ComponentType, type CSSProperties } from 'react'
import { closeInspect } from '../inspect'
import {
  BOX_STYLES,
  formatDate,
  isLocked,
  isSealed,
  isVaulted,
  KEEPSAKES,
  keepsakeUrl,
  KIND_INFO,
  splitDuration,
  type KeepsakeId,
  type Memory,
  type Thing,
} from '../memories'
import { deletePhoto, savePhoto, usePhotoUrl } from '../photos'
import { useStore } from '../store'
import { confirmDialog } from './Confirm'
import { KIND_ICON, mascot } from './icons'
import { useNow } from '../useNow'
import { BurnGate, LockedView } from './locks/LockedView'

/** Hidden while a capsule is still locked; reappears by itself the moment it opens. */
function DeleteButton({ m, onClick }: { m: Memory; onClick: () => void }) {
  const now = useNow(1000, isSealed(m))
  if (isLocked(m, now)) return null
  return (
    <button className="ghost danger" onClick={onClick}>
      Delete
    </button>
  )
}

/** Side panel for the memory being looked at: what's inside, and ways to add to it. */
export function MemoryPanel() {
  const m = useStore((s) => (s.inspecting ? s.memories[s.inspecting] : null))
  if (!m) return null
  if (isVaulted(m)) return <LockedView m={m} key={`${m.id}-locked`} />
  const View = VIEWS[m.kind]
  const view = View ? <Suspense fallback={null}><View m={m} key={m.id} /></Suspense> : <LegacyPanel m={m} />
  if (m.vault?.kind === 'burn') return <BurnGate m={m} key={`${m.id}-burn`}>{view}</BurnGate>
  if (View) return view
  return <LegacyPanel m={m} />
}

/** Each kind of memory has its own way of being opened (see ui/memory). */
const VIEWS: Partial<Record<Memory['kind'], ComponentType<{ m: Memory }>>> = {
  box: lazy(() => import('./memory/BoxRummage')),
  diary: lazy(() => import('./memory/DiaryBook')),
  capsule: lazy(() => import('./memory/CapsuleRitual')),
  frame: lazy(() => import('./memory/FrameStudio')),
  jar: lazy(() => import('./memory/JarView')),
}

function LegacyPanel({ m }: { m: Memory }) {
  const info = KIND_INFO[m.kind]
  const Icon = KIND_ICON[m.kind]
  const kindName = m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].name : info.name

  const remove = async () => {
    const ok = await confirmDialog({ title: `Delete "${m.title}"?`, body: "Everything inside it goes too. This can't be undone.", yes: 'Delete', danger: true })
    if (ok) closeInspect(() => useStore.getState().remove(m.id))
  }

  return (
    <aside className="panel" style={{ '--mem': m.color } as CSSProperties} key={m.id} aria-label={m.title}>
      <header className="panel-head">
        <input
          className="title-input"
          value={m.title}
          maxLength={60}
          aria-label="Name"
          onChange={(e) => useStore.getState().update(m.id, { title: e.target.value })}
        />
        <button className="icon-btn" aria-label="Close" onClick={() => closeInspect()}>
          <X size={16} strokeWidth={2.5} />
        </button>
      </header>
      <p className="panel-meta">
        <Icon size={15} strokeWidth={2} aria-hidden />
        {kindName}
        {m.kind !== 'frame' && <span>· {m.kind === 'diary' ? (m.things.length === 1 ? '1 entry' : `${m.things.length} entries`) : `${plural(m.things.length, 'thing')} inside`}</span>}
      </p>
      <div className="swatches small">
        {info.colors.map((c) => (
          <button
            key={c}
            className={c === m.color ? 'on' : ''}
            style={{ background: c }}
            aria-label={`Colour ${c}`}
            onClick={() => useStore.getState().update(m.id, { color: c })}
          />
        ))}
      </div>

      <div className="panel-body">
        {m.kind === 'box' && <BoxView m={m} />}
        {m.kind === 'diary' && <DiaryView m={m} />}
        {m.kind === 'capsule' && <CapsuleView m={m} />}
        {m.kind === 'frame' && <FrameView m={m} />}
      </div>

      <footer className="panel-foot">
        <button onClick={() => closeInspect(() => useStore.getState().grab(m.id))}>Carry it somewhere else</button>
        <DeleteButton m={m} onClick={remove} />
      </footer>
    </aside>
  )
}

// ------------------------------------------------------------------ shared bits

function Photo({ id, className = '' }: { id: string; className?: string }) {
  const url = usePhotoUrl(id)
  return url ? <img className={className} src={url} alt="" draggable={false} /> : <div className={`img-wait ${className}`} />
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

function Composer({ m, placeholder, label, keepsakes = false }: { m: Memory; placeholder: string; label: string; keepsakes?: boolean }) {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [sticker, setSticker] = useState<KeepsakeId | null>(null)
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const preview = useObjectUrl(file) ?? (sticker ? keepsakeUrl(sticker) : null)
  const empty = !text.trim() && !file && !sticker

  const submit = async () => {
    if (empty) return
    setBusy(true)
    try {
      const photo = file ? await savePhoto(file) : undefined
      useStore.getState().addThing(m.id, { text: text.trim(), photo, ...(sticker ? { sticker } : {}) })
      setText('')
      setFile(null)
      setSticker(null)
    } catch {
      alert("Sorry, that photo couldn't be read. Try a JPG or PNG.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="composer">
      <textarea className="handwritten" value={text} rows={3} placeholder={placeholder} onChange={(e) => setText(e.target.value)} />
      {preview && (
        <div className={`composer-preview ${sticker ? 'is-sticker' : ''}`}>
          <img src={preview} alt={sticker ? KEEPSAKES[sticker] : ''} />
          <button
            className="icon-btn small"
            aria-label={sticker ? 'Remove keepsake' : 'Remove photo'}
            onClick={() => {
              setFile(null)
              setSticker(null)
            }}
          >
            <X size={12} strokeWidth={3} />
          </button>
        </div>
      )}
      {picking && (
        <div className="keepsakes" role="listbox" aria-label="Keepsakes">
          {(Object.keys(KEEPSAKES) as KeepsakeId[]).map((k) => (
            <button
              key={k}
              role="option"
              aria-selected={k === sticker}
              title={KEEPSAKES[k]}
              aria-label={KEEPSAKES[k]}
              onClick={() => {
                setSticker(k)
                setFile(null)
                setPicking(false)
              }}
            >
              <img src={keepsakeUrl(k)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <div className="composer-row">
        <div className="chips">
          <label className="chip">
            <ImagePlus size={15} strokeWidth={2} aria-hidden /> {file ? 'Change photo' : 'Photo'}
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null)
                setSticker(null)
              }}
            />
          </label>
          {keepsakes && (
            <button className={`chip ${picking ? 'on' : ''}`} aria-expanded={picking} onClick={() => setPicking(!picking)}>
              <Package size={15} strokeWidth={2} aria-hidden /> Keepsake
            </button>
          )}
        </div>
        <button disabled={busy || empty} onClick={submit}>
          {busy ? 'Saving…' : label}
        </button>
      </div>
    </div>
  )
}

function ThingCard({ m, t, editable }: { m: Memory; t: Thing; editable: boolean }) {
  return (
    <figure className={`thing ${t.sticker ? 'keepsake' : ''}`}>
      {t.sticker && <img className="sticker" src={keepsakeUrl(t.sticker)} alt={KEEPSAKES[t.sticker]} draggable={false} />}
      {t.photo && <Photo id={t.photo} />}
      {t.text && <figcaption className="handwritten">{t.text}</figcaption>}
      <time>{formatDate(t.at)}</time>
      {editable && (
        <button className="icon-btn small thing-x" aria-label="Remove" onClick={() => useStore.getState().removeThing(m.id, t.id)}>
          <X size={12} strokeWidth={3} />
        </button>
      )}
    </figure>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// ------------------------------------------------------------------ keepsake box

function BoxView({ m }: { m: Memory }) {
  const things = [...m.things].reverse()
  return (
    <>
      {!things.length && (
        <div className="empty">
          <img src={mascot('mochi-peek')} alt="" />
          <p>Empty for now. Put the first thing in: a photo, a note or a keepsake.</p>
        </div>
      )}
      <div className="things">
        {things.map((t) => (
          <ThingCard key={t.id} m={m} t={t} editable />
        ))}
      </div>
      <Composer m={m} placeholder="A note, a ticket stub, a little story…" label="Keep it in the box" keepsakes />
    </>
  )
}

// ------------------------------------------------------------------ diary

function DiaryView({ m }: { m: Memory }) {
  const entries = [...m.things].reverse()
  return (
    <>
      <h3 className="page-date">Today, {formatDate(Date.now())}</h3>
      <Composer m={m} placeholder="What happened today?" label="Save entry" />
      <div className="diary">
        {entries.length === 0 && <p className="muted">No entries yet.</p>}
        {entries.map((t) => (
          <article key={t.id} className="entry">
            <h4>{formatDate(t.at)}</h4>
            {t.photo && <Photo id={t.photo} />}
            <p className="handwritten">{t.text}</p>
            <button className="link danger" onClick={() => useStore.getState().removeThing(m.id, t.id)}>
              remove
            </button>
          </article>
        ))}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ time capsule

const DAY = 86_400_000
const PRESETS = [
  { label: 'In 1 minute', ms: 60_000 },
  { label: 'In 1 day', ms: DAY },
  { label: 'In 1 month', ms: 30 * DAY },
  { label: 'In 1 year', ms: 365 * DAY },
  { label: 'In 5 years', ms: 5 * 365 * DAY },
]

function CapsuleView({ m }: { m: Memory }) {
  const now = useNow(1000, isSealed(m))
  if (!isSealed(m)) return <CapsuleDraft m={m} />
  if (isLocked(m, now)) return <CapsuleLocked m={m} now={now} />
  return (
    <>
      <div className="banner open">
        <img src={mascot('mochi-cheer')} alt="" />
        <p>
          <b>It's open!</b> Sealed on {formatDate(m.sealedAt!)} and kept safe until {formatDate(m.unlockAt!)}.
        </p>
      </div>
      <div className="things">
        {m.things.map((t) => (
          <ThingCard key={t.id} m={m} t={t} editable={false} />
        ))}
      </div>
    </>
  )
}

function CapsuleDraft({ m }: { m: Memory }) {
  const [preset, setPreset] = useState<number | null>(365 * DAY)
  const [date, setDate] = useState('')
  const tomorrow = new Date(Date.now() + DAY).toISOString().slice(0, 10)
  const unlockAt = preset !== null ? Date.now() + preset : date ? new Date(`${date}T09:00`).getTime() : NaN
  const ready = m.things.length > 0 && Number.isFinite(unlockAt)

  const seal = async () => {
    const when = new Date(unlockAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })
    const ok = await confirmDialog({ title: `Seal until ${when}?`, body: 'Once sealed, nobody can open or change it before then.', yes: 'Seal it' })
    if (ok) useStore.getState().seal(m.id, unlockAt)
  }

  return (
    <>
      <p className="muted">Fill it with letters, photos and keepsakes, choose when it opens, then seal it shut.</p>
      <div className="things">
        {m.things.map((t) => (
          <ThingCard key={t.id} m={m} t={t} editable />
        ))}
      </div>
      <Composer m={m} placeholder="Dear future me…" label="Put it in the capsule" keepsakes />

      <h3 className="section">When should it open?</h3>
      <div className="chips">
        {PRESETS.map((p) => (
          <button key={p.label} className={`chip ${preset === p.ms ? 'on' : ''}`} onClick={() => setPreset(p.ms)}>
            {p.label}
          </button>
        ))}
        <label className={`chip ${preset === null ? 'on' : ''}`}>
          On
          <input
            type="date"
            min={tomorrow}
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setPreset(null)
            }}
          />
        </label>
      </div>
      <button className="seal" disabled={!ready} onClick={seal}>
        <Lock size={16} strokeWidth={2.5} aria-hidden /> Seal the capsule
      </button>
      {!m.things.length && <p className="muted small">Put at least one thing inside before sealing.</p>}
    </>
  )
}

function CapsuleLocked({ m, now }: { m: Memory; now: number }) {
  const left = splitDuration(m.unlockAt! - now)
  return (
    <div className="locked">
      <img className="sleeper" src={mascot('mochi-sleep')} alt="" />
      <p className="locked-title">
        <Lock size={16} strokeWidth={2.5} aria-hidden /> Sealed until {formatDate(m.unlockAt!)}
      </p>
      <div className="countdown">
        {(
          [
            ['days', left.days],
            ['hours', left.hours],
            ['min', left.minutes],
            ['sec', left.seconds],
          ] as const
        ).map(([k, v]) => (
          <div key={k}>
            <b>{String(v).padStart(2, '0')}</b>
            <span>{k}</span>
          </div>
        ))}
      </div>
      <p className="muted">
        Sealed on {formatDate(m.sealedAt!)} with {plural(m.things.length, 'thing')} inside. It stays shut until then.
      </p>
    </div>
  )
}

// ------------------------------------------------------------------ photo frame

function FrameView({ m }: { m: Memory }) {
  const t = m.things[0]
  const [busy, setBusy] = useState(false)

  const choose = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      const photo = await savePhoto(file)
      const st = useStore.getState()
      if (t) {
        void deletePhoto(t.photo)
        st.editThing(m.id, t.id, { photo })
      } else st.addThing(m.id, { text: '', photo })
    } catch {
      alert("Sorry, that photo couldn't be read. Try a JPG or PNG.")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="polaroid">
        {t?.photo ? <Photo id={t.photo} /> : <div className="img-empty">No photo yet</div>}
      </div>
      <label className="chip wide">
        <ImagePlus size={15} strokeWidth={2} aria-hidden /> {busy ? 'Saving…' : t?.photo ? 'Change photo' : 'Choose a photo'}
        <input type="file" accept="image/*" hidden onChange={(e) => choose(e.target.files?.[0])} />
      </label>
      <textarea
        className="caption handwritten"
        rows={2}
        placeholder="Write a caption…"
        value={t?.text ?? ''}
        onChange={(e) => {
          const st = useStore.getState()
          if (t) st.editThing(m.id, t.id, { text: e.target.value })
          else st.addThing(m.id, { text: e.target.value })
        }}
      />
    </>
  )
}

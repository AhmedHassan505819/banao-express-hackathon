import { ArrowRight, Hammer, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useDialog } from '../a11y'
import { openMemory } from '../roomActions'
import {
  cellKey,
  layoutRoom,
  MAX_ROOMS,
  neighbour,
  PALETTES,
  TEMPLATE_IDS,
  TEMPLATES,
  WALL_ORDER,
  WALLPAPERS,
  type Cell,
  type PaletteId,
  type Room,
  type TemplateId,
  type Wallpaper,
} from '../house'
import { BOX_STYLES, KIND_INFO, type Memory } from '../memories'
import type { RoomId } from '../rooms'
import { useStore } from '../store'
import { teleport } from '../travel'
import { KIND_ICON, mascot, TEMPLATE_ICON } from './icons'

type Choice = { room: RoomId } | { cell: Cell } | null

/** Blueprint of the whole house: travel to any room, or (in edit mode) build, restyle and remove rooms. */
export function HousePlan() {
  const plan = useStore((s) => s.plan)
  if (plan === 'closed') return null
  return <Plan edit={plan === 'edit'} />
}

function Plan({ edit }: { edit: boolean }) {
  const rooms = useStore((s) => s.rooms)
  const here = useStore((s) => s.room)
  const memories = useStore((s) => s.memories)
  const [pick, setPick] = useState<Choice>({ room: here })
  const dialog = useDialog<HTMLElement>()
  const list = Object.values(rooms)
  const full = list.length >= MAX_ROOMS

  const close = () => useStore.getState().setPlan('closed')
  const setEdit = (on: boolean) => useStore.getState().setPlan(on ? 'edit' : 'view')

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  // a picked room may have been removed
  useEffect(() => {
    if (pick && 'room' in pick && !rooms[pick.room]) setPick({ room: here })
  }, [rooms, pick, here])

  // grid bounds: every room, plus a ring of empty cells to build on while editing
  const { cols, rows, x0, y0, ghosts } = useMemo(() => {
    const xs = list.map((r) => r.cell[0])
    const ys = list.map((r) => r.cell[1])
    const pad = edit ? 1 : 0
    const x0 = Math.min(...xs) - pad
    const y0 = Math.min(...ys) - pad
    const taken = new Set(list.map((r) => cellKey(r.cell)))
    const ghosts: Cell[] = []
    if (edit && !full)
      for (let y = y0; y <= Math.max(...ys) + pad; y++)
        for (let x = x0; x <= Math.max(...xs) + pad; x++) {
          const c: Cell = [x, y]
          if (!taken.has(cellKey(c)) && WALL_ORDER.some((w) => neighbour(rooms, c, w))) ghosts.push(c)
        }
    return { cols: Math.max(...xs) + pad - x0 + 1, rows: Math.max(...ys) + pad - y0 + 1, x0, y0, ghosts }
  }, [rooms, edit, full])

  const count = (id: RoomId) => Object.values(memories).filter((m) => m.room === id).length
  const at = ([x, y]: Cell): CSSProperties => ({ gridColumn: x - x0 + 1, gridRow: y - y0 + 1 })

  // doors between rooms that touch, drawn on the shared wall
  const doors = list.flatMap((r) =>
    (['east', 'south'] as const)
      .filter((w) => neighbour(rooms, r.cell, w))
      .map((w) => ({ key: `${r.id}-${w}`, r, w })),
  )

  const picked = pick && 'room' in pick ? rooms[pick.room] : null
  const pickedCell = pick && 'cell' in pick ? pick.cell : null

  return (
    <div className="plan-backdrop" onClick={close}>
      <section ref={dialog} className="plan" role="dialog" aria-modal="true" aria-labelledby="plan-title" onClick={(e) => e.stopPropagation()}>
        <header className="plan-head">
          <div>
            <h2 id="plan-title">House plan</h2>
            <p className="muted">
              {list.length === 1 ? '1 room' : `${list.length} rooms`} ·{' '}
              {edit ? 'Pick a dashed square to build a room there' : 'Pick a room to see what is inside'}
            </p>
          </div>
          <div className="plan-actions">
            <button className={`${edit ? '' : 'ghost'} plan-edit`} aria-pressed={edit} onClick={() => setEdit(!edit)}>
              {edit ? 'Done' : (
                <>
                  <Pencil size={15} strokeWidth={2.25} aria-hidden /> Edit house
                </>
              )}
            </button>
            <button className="icon-btn" aria-label="Close house plan" onClick={close}>
              <X size={16} strokeWidth={2.5} />
            </button>
          </div>
        </header>

        <div className="plan-main">
          <div className="blueprint">
            <div className="plan-grid" style={{ gridTemplateColumns: `repeat(${cols}, var(--cell))`, gridTemplateRows: `repeat(${rows}, var(--cell))` }}>
              {list.map((r) => (
                <RoomTile
                  key={r.id}
                  room={r}
                  style={at(r.cell)}
                  here={r.id === here}
                  picked={picked?.id === r.id}
                  count={count(r.id)}
                  onPick={() => setPick({ room: r.id })}
                  onGo={() => {
                    if (edit || r.id === here) return
                    close()
                    teleport(r.id)
                  }}
                />
              ))}
              {doors.map(({ key, r, w }) => (
                <span key={key} className={`plan-door ${w}`} style={at(r.cell)} aria-hidden />
              ))}
              {ghosts.map((c) => (
                <button
                  key={cellKey(c)}
                  className={`plan-ghost ${pickedCell && cellKey(pickedCell) === cellKey(c) ? 'picked' : ''}`}
                  style={at(c)}
                  aria-label="Build a room here"
                  onClick={() => setPick({ cell: c })}
                >
                  <Plus size={22} strokeWidth={2} aria-hidden />
                </button>
              ))}
            </div>
          </div>

          <aside className="plan-side">
            {pickedCell && edit ? (
              <NewRoom key={cellKey(pickedCell)} cell={pickedCell} onBuilt={(id) => setPick({ room: id })} />
            ) : picked && edit ? (
              <EditRoom key={picked.id} room={picked} here={picked.id === here} count={count(picked.id)} />
            ) : picked ? (
              <RoomCard room={picked} here={picked.id === here} memories={Object.values(memories).filter((m) => m.room === picked.id)} onGo={close} />
            ) : (
              <p className="muted">Pick a room.</p>
            )}
            {edit && full && <p className="muted small">The house is full: {MAX_ROOMS} rooms is the most it can hold.</p>}
          </aside>
        </div>
      </section>
    </div>
  )
}

function RoomTile({
  room,
  style,
  here,
  picked,
  count,
  onPick,
  onGo,
}: {
  room: Room
  style: CSSProperties
  here: boolean
  picked: boolean
  count: number
  onPick: () => void
  onGo: () => void
}) {
  const p = PALETTES[room.palette]
  const Icon = TEMPLATE_ICON[room.template]
  const win = layoutRoom(useStore.getState().rooms, room.id)?.window ?? 'north'
  return (
    <button
      className={`plan-room paper-${room.wallpaper} ${picked ? 'picked' : ''}`}
      style={{ ...style, '--wall': p.wall, '--accent': p.accent } as CSSProperties}
      aria-pressed={picked}
      onClick={onPick}
      onDoubleClick={onGo}
    >
      <span className={`plan-window ${win}`} aria-hidden />
      <Icon size={20} strokeWidth={2} aria-hidden className="plan-icon" />
      <b>{room.name}</b>
      <small>{count === 1 ? '1 memory' : `${count} memories`}</small>
      {here && <img className="here" src={mascot('mochi')} alt="You are here" />}
    </button>
  )
}

function RoomCard({ room, here, memories, onGo }: { room: Room; here: boolean; memories: Memory[]; onGo: () => void }) {
  const t = TEMPLATES[room.template]
  return (
    <div className="plan-card">
      <h3>{room.name}</h3>
      {t.name !== room.name && <p className="muted">{t.name}</p>}
      {memories.length ? (
        <ul className="plan-memories">
          {memories.map((m) => {
            const Icon = KIND_ICON[m.kind]
            return (
              <li key={m.id}>
                <button onClick={() => openMemory(m.id)} title={`Open ${m.title}`}>
                  <span className="dot" style={{ background: m.color }} aria-hidden>
                    <Icon size={13} strokeWidth={2.25} />
                  </span>
                  {m.title}
                  <small>{m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].name : KIND_INFO[m.kind].name}</small>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="muted">No memories here yet.</p>
      )}
      {here ? (
        <p className="you-are-here">
          <img src={mascot('mochi')} alt="" /> You are here
        </p>
      ) : (
        <button
          onClick={() => {
            onGo()
            teleport(room.id)
          }}
        >
          Go to {room.name} <ArrowRight size={16} strokeWidth={2.5} aria-hidden />
        </button>
      )}
    </div>
  )
}

function Look({ palette, wallpaper, onPalette, onWallpaper }: { palette: PaletteId; wallpaper: Wallpaper; onPalette: (p: PaletteId) => void; onWallpaper: (w: Wallpaper) => void }) {
  return (
    <>
      <div className="field">
        <span>Colours</span>
        <div className="swatches">
          {(Object.keys(PALETTES) as PaletteId[]).map((id) => (
            <button
              key={id}
              className={id === palette ? 'on' : ''}
              style={{ background: `linear-gradient(135deg, ${PALETTES[id].wall} 50%, ${PALETTES[id].accent} 50%)` }}
              aria-label={PALETTES[id].name}
              title={PALETTES[id].name}
              onClick={() => onPalette(id)}
            />
          ))}
        </div>
      </div>
      <div className="field">
        <span>Wallpaper</span>
        <div className="chips">
          {(Object.keys(WALLPAPERS) as Wallpaper[]).map((w) => (
            <button key={w} className={`chip ${w === wallpaper ? 'on' : ''}`} aria-pressed={w === wallpaper} onClick={() => onWallpaper(w)}>
              {WALLPAPERS[w]}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function NewRoom({ cell, onBuilt }: { cell: Cell; onBuilt: (id: RoomId) => void }) {
  const [template, setTemplate] = useState<TemplateId>('bedroom')
  const [name, setName] = useState('')
  const [palette, setPalette] = useState<PaletteId>(TEMPLATES.bedroom.palette)
  const [wallpaper, setWallpaper] = useState<Wallpaper>(TEMPLATES.bedroom.wallpaper)

  const build = () => {
    const id = useStore.getState().addRoom(cell, template, name, { palette, wallpaper })
    if (id) onBuilt(id)
  }

  return (
    <div className="plan-card">
      <h3>Build a room here</h3>
      <div className="templates">
        {TEMPLATE_IDS.map((id) => {
          const Icon = TEMPLATE_ICON[id]
          const t = TEMPLATES[id]
          return (
            <button
              key={id}
              className={`template-card ${id === template ? 'on' : ''}`}
              aria-pressed={id === template}
              onClick={() => {
                setTemplate(id)
                setPalette(t.palette)
                setWallpaper(t.wallpaper)
              }}
            >
              <Icon size={18} strokeWidth={2} aria-hidden />
              <b>{t.name}</b>
              <small>{t.blurb}</small>
            </button>
          )
        })}
      </div>
      <label className="field">
        <span>Name it</span>
        <input value={name} maxLength={28} placeholder={TEMPLATES[template].name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && build()} />
      </label>
      <Look palette={palette} wallpaper={wallpaper} onPalette={setPalette} onWallpaper={setWallpaper} />
      <button className="wide" onClick={build}>
        <Hammer size={16} strokeWidth={2.25} aria-hidden /> Build {name.trim() || TEMPLATES[template].name}
      </button>
    </div>
  )
}

function EditRoom({ room, here, count }: { room: Room; here: boolean; count: number }) {
  const st = useStore.getState()
  const only = Object.keys(useStore((s) => s.rooms)).length < 2
  const reason = here ? "You're standing in it. Go to another room first." : count ? 'Carry its memories to another room first.' : only ? 'A house needs at least one room.' : null

  return (
    <div className="plan-card">
      <label className="field first">
        <span>Room name</span>
        <input value={room.name} maxLength={28} onChange={(e) => st.updateRoom(room.id, { name: e.target.value })} />
      </label>
      <p className="muted small">{TEMPLATES[room.template].name} furniture</p>
      <Look
        palette={room.palette}
        wallpaper={room.wallpaper}
        onPalette={(palette) => st.updateRoom(room.id, { palette })}
        onWallpaper={(wallpaper) => st.updateRoom(room.id, { wallpaper })}
      />
      <button className="ghost danger" disabled={!!reason} onClick={() => st.removeRoom(room.id)}>
        <Trash2 size={15} strokeWidth={2.25} aria-hidden /> Remove room
      </button>
      {reason && <p className="muted small">{reason}</p>}
    </div>
  )
}

import { DoorOpen, PawPrint } from 'lucide-react'
import { useState } from 'react'
import { KIND_INFO } from '../memories'
import { petName, usePet } from '../pet'
import { lookAt, openMemory, putDown } from '../roomActions'
import { DOOR_X, onWall } from '../rooms'
import { useLayout, useStore } from '../store'
import { travel } from '../travel'
import { KIND_ICON } from './icons'

/**
 * Everything you can click in the 3D room, as a plain list: memories, doors and the pet. It opens
 * from the room's name, and by itself when you reach it with Tab. Moving through it turns the room
 * to face each thing.
 */
export function RoomList() {
  const [open, setOpen] = useState(false)
  const layout = useLayout()
  const rooms = useStore((s) => s.rooms)
  const room = useStore((s) => s.rooms[s.room])
  const all = useStore((s) => s.memories)
  const held = useStore((s) => (s.held ? s.memories[s.held] : null))
  const busy = useStore((s) => s.phase !== 'idle')
  usePet((s) => s.chosen) // the pet's name changes with it
  const here = Object.values(all).filter((m) => m.room === room?.id && layout?.slots[m.slot])

  return (
    <div className="room-nav">
      <button className="room-chip" aria-expanded={open} aria-controls="room-list" onClick={() => setOpen(!open)} title="List everything in this room" data-focus-home>
        {room?.name}
        <small>{here.length === 1 ? '1 memory' : `${here.length} memories`}</small>
      </button>
      <nav id="room-list" className={`room-list${open ? '' : ' tab-reveal'}`} aria-label="In this room">
        <ul>
          {held && (
            <li>
              <button className="on" disabled={busy} onClick={putDown}>
                Put down {held.title}
              </button>
            </li>
          )}
          {here.map((m) => {
            const Icon = KIND_ICON[m.kind]
            const [x, , z] = layout!.slots[m.slot].pos
            return (
              <li key={m.id}>
                <button
                  disabled={!!held}
                  onFocus={() => lookAt(x, z)}
                  onClick={() => {
                    setOpen(false)
                    openMemory(m.id)
                  }}
                >
                  <Icon size={16} strokeWidth={2.25} aria-hidden />
                  <span>
                    {m.title}
                    <small>{KIND_INFO[m.kind].name}</small>
                  </span>
                </button>
              </li>
            )
          })}
          {layout?.doors.map((d) => {
            const [x, , z] = onWall(d.wall, DOOR_X)
            return (
              <li key={d.to}>
                <button disabled={busy} onFocus={() => lookAt(x, z)} onClick={() => travel(d)}>
                  <DoorOpen size={16} strokeWidth={2.25} aria-hidden />
                  <span>Go to {rooms[d.to]?.name}</span>
                </button>
              </li>
            )
          })}
          <li>
            <button
              disabled={busy}
              onClick={() => {
                setOpen(false)
                usePet.getState().setMenu(usePet.getState().chosen)
              }}
            >
              <PawPrint size={16} strokeWidth={2.25} aria-hidden />
              <span>Play with {petName()}</span>
            </button>
          </li>
        </ul>
      </nav>
    </div>
  )
}

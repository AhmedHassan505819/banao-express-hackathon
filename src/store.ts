import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { cellKey, demoHouse, layoutRoom, MAX_ROOMS, neighbour, TEMPLATES, WALL_ORDER, type Cell, type Room, type TemplateId } from './house'
import { demoMemories, KIND_INFO, uid, isLocked, isSealed, type BoxStyle, type Memory, type MemoryKind, type Thing } from './memories'
import { deletePhoto } from './photos'
import type { RoomId } from './rooms'

type Phase = 'idle' | 'traveling' | 'inspecting'
export type PlanMode = 'closed' | 'view' | 'edit'

interface State {
  room: RoomId
  rooms: Record<RoomId, Room>
  memories: Record<string, Memory>
  plan: PlanMode
  held: string | null
  phase: Phase
  openingDoor: RoomId | null
  inspecting: string | null

  /** Pick up a memory. If already holding one, the two swap places. */
  grab: (id: string) => void
  /** Put the carried memory on an empty spot. */
  place: (room: RoomId, slot: number) => void
  /** Make a new memory and put it in your hands. */
  create: (kind: MemoryKind, title: string, color: string, style?: BoxStyle) => string | null
  update: (id: string, patch: Partial<Pick<Memory, 'title' | 'color'>>) => void
  addThing: (id: string, thing: Omit<Thing, 'id' | 'at'>) => void
  editThing: (id: string, thingId: string, patch: Partial<Pick<Thing, 'text' | 'photo'>>) => void
  removeThing: (id: string, thingId: string) => void
  seal: (id: string, unlockAt: number) => void
  remove: (id: string) => void

  /** Build a room on an empty cell next to the house. */
  addRoom: (cell: Cell, template: TemplateId, name: string, look?: Pick<Room, 'palette' | 'wallpaper'>) => RoomId | null
  updateRoom: (id: RoomId, patch: Partial<Pick<Room, 'name' | 'palette' | 'wallpaper'>>) => void
  /** Only empty rooms you are not standing in can be taken down. */
  removeRoom: (id: RoomId) => void
  /** Clear everything and start again from one empty room. */
  newHouse: (template: TemplateId) => void
  setPlan: (plan: PlanMode) => void

  setRoom: (room: RoomId) => void
  setPhase: (phase: Phase) => void
  setOpeningDoor: (to: RoomId | null) => void
  setInspecting: (id: string | null) => void
  reset: () => void
}

/** Sealed capsules that are still locked cannot be changed. */
const editable = (m?: Memory) => !!m && !isSealed(m)

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const patchMemory = (id: string, fn: (m: Memory) => Memory) => {
        const m = get().memories[id]
        if (m) set({ memories: { ...get().memories, [id]: fn(m) } })
      }

      return {
        room: 'bedroom',
        rooms: demoHouse(),
        memories: demoMemories(),
        plan: 'closed',
        held: null,
        phase: 'idle',
        openingDoor: null,
        inspecting: null,

        grab: (id) => {
          const { memories, held, phase } = get()
          const m = memories[id]
          if (phase !== 'idle' || !m?.room) return
          const next = { ...memories }
          if (held) next[held] = { ...next[held], room: m.room, slot: m.slot }
          next[id] = { ...m, room: null }
          set({ memories: next, held: id })
        },

        place: (room, slot) => {
          const { memories, held, phase, rooms } = get()
          if (phase !== 'idle' || !held || !rooms[room]) return
          if (slot >= TEMPLATES[rooms[room].template].slots.length) return
          if (Object.values(memories).some((m) => m.room === room && m.slot === slot)) return
          set({ memories: { ...memories, [held]: { ...memories[held], room, slot } }, held: null })
        },

        create: (kind, title, color, style) => {
          if (get().held) return null
          const id = uid()
          const m: Memory = {
            id,
            kind,
            ...(kind === 'box' ? { style: style ?? 'gift' } : {}),
            title: title.trim() || KIND_INFO[kind].placeholder,
            color,
            room: null,
            slot: 0,
            createdAt: Date.now(),
            things: [],
          }
          set({ memories: { ...get().memories, [id]: m }, held: id })
          return id
        },

        update: (id, patch) => patchMemory(id, (m) => ({ ...m, ...patch })),

        addThing: (id, thing) => {
          if (!editable(get().memories[id])) return
          patchMemory(id, (m) => ({ ...m, things: [...m.things, { ...thing, id: uid(), at: Date.now() }] }))
        },

        editThing: (id, thingId, patch) => {
          if (!editable(get().memories[id])) return
          patchMemory(id, (m) => ({ ...m, things: m.things.map((t) => (t.id === thingId ? { ...t, ...patch } : t)) }))
        },

        removeThing: (id, thingId) => {
          const m = get().memories[id]
          if (!editable(m)) return
          void deletePhoto(m!.things.find((t) => t.id === thingId)?.photo)
          patchMemory(id, (mm) => ({ ...mm, things: mm.things.filter((t) => t.id !== thingId) }))
        },

        seal: (id, unlockAt) => {
          const m = get().memories[id]
          if (!m || m.kind !== 'capsule' || isSealed(m) || !m.things.length) return
          patchMemory(id, (mm) => ({ ...mm, sealedAt: Date.now(), unlockAt }))
        },

        remove: (id) => {
          const m = get().memories[id]
          if (!m || isLocked(m)) return
          m.things.forEach((t) => void deletePhoto(t.photo))
          const next = { ...get().memories }
          delete next[id]
          set({ memories: next, held: get().held === id ? null : get().held })
        },

        addRoom: (cell, template, name, look) => {
          const { rooms } = get()
          const list = Object.values(rooms)
          if (list.length >= MAX_ROOMS) return null
          if (list.some((r) => cellKey(r.cell) === cellKey(cell))) return null
          if (list.length && !WALL_ORDER.some((w) => neighbour(rooms, cell, w))) return null
          const t = TEMPLATES[template]
          const id = uid()
          const room: Room = {
            id,
            name: name.trim() || t.name,
            template,
            cell,
            palette: look?.palette ?? t.palette,
            wallpaper: look?.wallpaper ?? t.wallpaper,
          }
          set({ rooms: { ...rooms, [id]: room } })
          return id
        },

        updateRoom: (id, patch) => {
          const r = get().rooms[id]
          if (!r) return
          const next = { ...r, ...patch }
          if (patch.name !== undefined) next.name = patch.name.trim() || TEMPLATES[r.template].name
          set({ rooms: { ...get().rooms, [id]: next } })
        },

        removeRoom: (id) => {
          const { rooms, memories, room } = get()
          if (id === room || Object.keys(rooms).length < 2) return
          if (Object.values(memories).some((m) => m.room === id)) return
          const next = { ...rooms }
          delete next[id]
          set({ rooms: next })
        },

        newHouse: (template) => {
          Object.values(get().memories).forEach((m) => m.things.forEach((t) => void deletePhoto(t.photo)))
          const id = uid()
          const t = TEMPLATES[template]
          set({
            rooms: { [id]: { id, name: t.name, template, cell: [0, 0], palette: t.palette, wallpaper: t.wallpaper } },
            room: id,
            memories: {},
            held: null,
            inspecting: null,
          })
        },

        setPlan: (plan) => set({ plan }),
        setRoom: (room) => set({ room }),
        setPhase: (phase) => set({ phase }),
        setOpeningDoor: (openingDoor) => set({ openingDoor }),
        setInspecting: (inspecting) => set({ inspecting }),
        reset: () =>
          set({ room: 'bedroom', rooms: demoHouse(), memories: demoMemories(), held: null, inspecting: null }),
      }
    },
    {
      name: 'memory-house-v2',
      version: 3,
      partialize: (s) => ({ room: s.room, rooms: s.rooms, memories: s.memories, held: s.held }),
      // v2 houses had three fixed rooms: keep their memories, rehoused on the new furniture
      migrate: (persisted, version) => {
        const p = persisted as Partial<State>
        if (version < 3 || !p.rooms) p.rooms = demoHouse()
        return p as State
      },
      merge: (persisted, current) => {
        const p = persisted as Partial<State>
        const rooms = p.rooms && Object.keys(p.rooms).length ? p.rooms : current.rooms
        const memories = rehome(rooms, p.memories ?? current.memories)
        const room = p.room && rooms[p.room] ? p.room : Object.keys(rooms)[0]
        const held = p.held && memories[p.held] && !memories[p.held].room ? p.held : null
        return { ...current, rooms, memories, room, held }
      },
    },
  ),
)

/** Make sure every memory sits on a real, unshared spot; move any that don't to the first free one. */
function rehome(rooms: Record<RoomId, Room>, memories: Record<string, Memory>) {
  const taken = new Set<string>()
  const homeless: Memory[] = []
  const next: Record<string, Memory> = {}
  for (const m of Object.values(memories)) {
    if (!m.room) {
      next[m.id] = m
      continue
    }
    const r = rooms[m.room]
    const key = `${m.room}:${m.slot}`
    if (r && m.slot < TEMPLATES[r.template].slots.length && !taken.has(key)) {
      taken.add(key)
      next[m.id] = m
    } else homeless.push(m)
  }
  for (const m of homeless) {
    // a free spot in the memory's own room first, then anywhere in the house
    const free = Object.values(rooms)
      .sort((a, b) => Number(b.id === m.room) - Number(a.id === m.room))
      .flatMap((r) => TEMPLATES[r.template].slots.map((_, i) => ({ room: r.id, slot: i })))
      .find((s) => !taken.has(`${s.room}:${s.slot}`))
    if (!free) continue
    taken.add(`${free.room}:${free.slot}`)
    next[m.id] = { ...m, room: free.room, slot: free.slot }
  }
  return next
}

/** Layout of a room (the one you are in by default); cached until the house changes. */
export function useLayout(id?: RoomId) {
  const rooms = useStore((s) => s.rooms)
  const current = useStore((s) => s.room)
  return layoutRoom(rooms, id ?? current)
}

export function getLayout(id?: RoomId) {
  const s = useStore.getState()
  return layoutRoom(s.rooms, id ?? s.room)
}

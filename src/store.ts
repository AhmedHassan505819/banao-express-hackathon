import { delMany } from 'idb-keyval'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { VISIT } from './visit'
import { scatter, startingHouse } from './seed'
import { cellKey, demoHouse, layoutRoom, MAX_ROOMS, neighbour, TEMPLATES, WALL_ORDER, type Cell, type PaletteId, type Room, type TemplateId, type Wallpaper } from './house'
import { demoMemories, KIND_INFO, uid, isLocked, isSealed, isVaulted, type Vault, type BoxStyle, type Memory, type MemoryKind, type Pose, type Thing } from './memories'
import { deleteMedia } from './media'
import { deletePhoto } from './photos'
import type { RoomId } from './rooms'

type Phase = 'idle' | 'traveling' | 'inspecting'
export type PlanMode = 'closed' | 'view' | 'edit'

/** Who lives here. null until someone has moved in (the sample house has no owner). */
export interface Profile {
  name: string
  houseName: string
  since: number
}

export interface FirstRoom {
  template: TemplateId
  palette: PaletteId
  wallpaper: Wallpaper
}

interface State {
  profile: Profile | null
  room: RoomId
  rooms: Record<RoomId, Room>
  memories: Record<string, Memory>
  plan: PlanMode
  held: string | null
  phase: Phase
  openingDoor: RoomId | null
  inspecting: string | null
  /** A memory shown off (lid open) on the landing page tour. Not saved. */
  showcase: string | null

  /** Pick up a memory. If already holding one, the two swap places. */
  grab: (id: string) => void
  /** Put the carried memory on an empty spot. */
  place: (room: RoomId, slot: number) => void
  /** Make a new memory and put it in your hands. */
  create: (kind: MemoryKind, title: string, color: string, style?: BoxStyle) => string | null
  update: (id: string, patch: Partial<Pick<Memory, 'title' | 'color' | 'intent'>>) => void
  /** Returns the new thing's id (null if the memory can't be changed). */
  addThing: (id: string, thing: Omit<Thing, 'id' | 'at'> & { at?: number }) => string | null
  editThing: (id: string, thingId: string, patch: Partial<Omit<Thing, 'id'>>) => void
  /** Remember where things came to rest in a keepsake box. */
  setPoses: (id: string, poses: Record<string, Pose>) => void
  removeThing: (id: string, thingId: string) => void
  seal: (id: string, unlockAt: number) => void
  /** Lock a memory away (its things replaced by `things`, usually none) or open it again. */
  setVault: (id: string, vault: Vault | undefined, things: Thing[], openedWith?: string[]) => void
  remove: (id: string) => void

  /** Build a room on an empty cell next to the house. */
  addRoom: (cell: Cell, template: TemplateId, name: string, look?: Pick<Room, 'palette' | 'wallpaper'>) => RoomId | null
  updateRoom: (id: RoomId, patch: Partial<Pick<Room, 'name' | 'palette' | 'wallpaper'>>) => void
  /** Only empty rooms you are not standing in can be taken down. */
  removeRoom: (id: RoomId) => void
  /** Clear everything and start again from one empty room. */
  newHouse: (template: TemplateId) => void
  setPlan: (plan: PlanMode) => void

  /** Show a single bare room while the first room is being chosen (nothing is kept). */
  previewRoom: (first: FirstRoom) => void
  /** Move in: a fresh house of three rooms (the chosen one plus two more), each with containers already lying about. */
  moveIn: (profile: Omit<Profile, 'since'>, first: FirstRoom) => void
  /** The furnished sample house, with its memories, for a look around. */
  loadSample: () => void
  /** Replace everything with a house saved elsewhere (the cloud). */
  hydrate: (data: Saved) => void

  setRoom: (room: RoomId) => void
  setPhase: (phase: Phase) => void
  setOpeningDoor: (to: RoomId | null) => void
  setInspecting: (id: string | null) => void
  setShowcase: (id: string | null) => void
  reset: () => void
}

/** Sealed capsules that are still locked cannot be changed. */
const editable = (m?: Memory) => !!m && !isSealed(m) && !isVaulted(m)

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const patchMemory = (id: string, fn: (m: Memory) => Memory) => {
        const m = get().memories[id]
        if (m) set({ memories: { ...get().memories, [id]: fn(m) } })
      }

      return {
        profile: null,
        room: 'bedroom',
        rooms: demoHouse(),
        memories: demoMemories(),
        plan: 'closed',
        held: null,
        phase: 'idle',
        openingDoor: null,
        inspecting: null,
        showcase: null,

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
          if (!editable(get().memories[id])) return null
          const tid = uid()
          patchMemory(id, (m) => ({ ...m, things: [...m.things, { at: Date.now(), ...thing, id: tid }] }))
          return tid
        },

        setPoses: (id, poses) =>
          patchMemory(id, (m) => ({ ...m, things: m.things.map((t) => (poses[t.id] ? { ...t, pose: poses[t.id] } : t)) })),

        editThing: (id, thingId, patch) => {
          if (!editable(get().memories[id])) return
          patchMemory(id, (m) => ({ ...m, things: m.things.map((t) => (t.id === thingId ? { ...t, ...patch } : t)) }))
        },

        removeThing: (id, thingId) => {
          const m = get().memories[id]
          if (!editable(m)) return
          const t = m!.things.find((tt) => tt.id === thingId)
          void deletePhoto(t?.photo)
          void deleteMedia(t?.video ?? t?.audio)
          patchMemory(id, (mm) => ({ ...mm, things: mm.things.filter((t) => t.id !== thingId) }))
        },

        seal: (id, unlockAt) => {
          const m = get().memories[id]
          if (!m || m.kind !== 'capsule' || isSealed(m) || !m.things.length) return
          patchMemory(id, (mm) => ({ ...mm, sealedAt: Date.now(), unlockAt }))
        },

        setVault: (id, vault, things, openedWith) =>
          patchMemory(id, (mm) => ({ ...mm, vault, things, ...(openedWith ? { openedWith } : {}) })),

        remove: (id) => {
          const m = get().memories[id]
          if (!m || isLocked(m)) return
          m.things.forEach((t) => {
            void deletePhoto(t.photo)
            void deleteMedia(t.video ?? t.audio)
          })
          if (m.vault && 'blobs' in m.vault) m.vault.blobs.forEach((b) => void delMany([`sealed:${b}`]))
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
          const found = scatter(room, new Set(), 2 + Math.round(Math.random()))
          set({ rooms: { ...rooms, [id]: room }, memories: { ...get().memories, ...Object.fromEntries(found.map((m) => [m.id, m])) } })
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

        previewRoom: (first) => {
          const t = TEMPLATES[first.template]
          set({
            rooms: { preview: { id: 'preview', name: t.name, template: first.template, cell: [0, 0], palette: first.palette, wallpaper: first.wallpaper } },
            room: 'preview',
            memories: {},
            held: null,
            inspecting: null,
          })
        },

        moveIn: (profile, first) => {
          Object.values(get().memories).forEach((m) => m.things.forEach((t) => void deletePhoto(t.photo)))
          const id = uid()
          const t = TEMPLATES[first.template]
          const room: Room = { id, name: t.name, template: first.template, cell: [0, 0], palette: first.palette, wallpaper: first.wallpaper }
          const house = startingHouse(room, profile.name)
          set({
            profile: { ...profile, since: Date.now() },
            rooms: house.rooms,
            room: id,
            memories: house.memories,
            held: null,
            inspecting: null,
            plan: 'closed',
          })
        },

        loadSample: () =>
          set({ profile: null, room: 'bedroom', rooms: demoHouse(), memories: demoMemories(), held: null, inspecting: null, plan: 'closed' }),

        hydrate: (data) => {
          const rooms = data.rooms && Object.keys(data.rooms).length ? data.rooms : get().rooms
          const memories = rehome(rooms, data.memories ?? {})
          const room = data.room && rooms[data.room] ? data.room : Object.keys(rooms)[0]
          set({ profile: data.profile ?? get().profile, rooms, memories, room, held: null, inspecting: null })
        },
        setRoom: (room) => set({ room }),
        setPhase: (phase) => set({ phase }),
        setOpeningDoor: (openingDoor) => set({ openingDoor }),
        setInspecting: (inspecting) => set({ inspecting }),
        setShowcase: (showcase) => set({ showcase }),
        reset: () =>
          set({ room: 'bedroom', rooms: demoHouse(), memories: demoMemories(), held: null, inspecting: null }),
      }
    },
    {
      // a visit to someone's shared house lives only in this tab, apart from your own house
      name: VISIT ? `memory-house-visit-${VISIT}` : 'memory-house-v2',
      storage: createJSONStorage(() => (VISIT ? sessionStorage : localStorage)),
      version: 4,
      partialize: (s): Saved => ({ profile: s.profile, room: s.room, rooms: s.rooms, memories: s.memories, held: s.held }),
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
        return { ...current, profile: p.profile ?? null, rooms, memories, room, held }
      },
    },
  ),
)

/** What is kept between visits (and in the cloud). */
export type Saved = Pick<State, 'profile' | 'room' | 'rooms' | 'memories' | 'held'>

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

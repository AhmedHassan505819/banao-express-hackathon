import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { demoMemories, KIND_INFO, uid, isLocked, isSealed, type Memory, type MemoryKind, type Thing } from './memories'
import { deletePhoto } from './photos'
import type { RoomId } from './rooms'

type Phase = 'idle' | 'traveling' | 'inspecting'

interface State {
  room: RoomId
  memories: Record<string, Memory>
  held: string | null
  phase: Phase
  openingDoor: RoomId | null
  inspecting: string | null

  /** Pick up a memory. If already holding one, the two swap places. */
  grab: (id: string) => void
  /** Put the carried memory on an empty spot. */
  place: (room: RoomId, slot: number) => void
  /** Make a new memory and put it in your hands. */
  create: (kind: MemoryKind, title: string, color: string) => string | null
  update: (id: string, patch: Partial<Pick<Memory, 'title' | 'color'>>) => void
  addThing: (id: string, thing: Omit<Thing, 'id' | 'at'>) => void
  editThing: (id: string, thingId: string, patch: Partial<Pick<Thing, 'text' | 'photo'>>) => void
  removeThing: (id: string, thingId: string) => void
  seal: (id: string, unlockAt: number) => void
  remove: (id: string) => void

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
        memories: demoMemories(),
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
          const { memories, held, phase } = get()
          if (phase !== 'idle' || !held) return
          if (Object.values(memories).some((m) => m.room === room && m.slot === slot)) return
          set({ memories: { ...memories, [held]: { ...memories[held], room, slot } }, held: null })
        },

        create: (kind, title, color) => {
          if (get().held) return null
          const id = uid()
          const m: Memory = {
            id,
            kind,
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

        setRoom: (room) => set({ room }),
        setPhase: (phase) => set({ phase }),
        setOpeningDoor: (openingDoor) => set({ openingDoor }),
        setInspecting: (inspecting) => set({ inspecting }),
        reset: () => set({ room: 'bedroom', memories: demoMemories(), held: null, inspecting: null }),
      }
    },
    {
      name: 'memory-house-v2',
      partialize: (s) => ({ room: s.room, memories: s.memories, held: s.held }),
    },
  ),
)

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { INITIAL_ITEMS, type ItemState, type RoomId } from './rooms'

type Phase = 'idle' | 'traveling'

interface State {
  room: RoomId
  items: Record<string, ItemState>
  held: string | null
  phase: Phase
  openingDoor: RoomId | null
  /** Pick up an item. If already holding one, the two swap places. */
  grab: (id: string) => void
  /** Put the held item on an empty slot of a room. */
  place: (room: RoomId, slot: number) => void
  setRoom: (room: RoomId) => void
  setPhase: (phase: Phase) => void
  setOpeningDoor: (to: RoomId | null) => void
  reset: () => void
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      room: 'bedroom',
      items: INITIAL_ITEMS,
      held: null,
      phase: 'idle',
      openingDoor: null,

      grab: (id) => {
        const { items, held, phase } = get()
        const it = items[id]
        if (phase !== 'idle' || !it?.room) return
        const next = { ...items }
        if (held) next[held] = { ...next[held], room: it.room, slot: it.slot }
        next[id] = { ...it, room: null }
        set({ items: next, held: id })
      },

      place: (room, slot) => {
        const { items, held, phase } = get()
        if (phase !== 'idle' || !held) return
        const taken = Object.values(items).some((i) => i.room === room && i.slot === slot)
        if (taken) return
        set({ items: { ...items, [held]: { ...items[held], room, slot } }, held: null })
      },

      setRoom: (room) => set({ room }),
      setPhase: (phase) => set({ phase }),
      setOpeningDoor: (openingDoor) => set({ openingDoor }),
      reset: () => set({ room: 'bedroom', items: INITIAL_ITEMS, held: null }),
    }),
    {
      name: 'memory-house-v1',
      partialize: (s) => ({ room: s.room, items: s.items, held: s.held }),
    },
  ),
)

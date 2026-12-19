import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Mochi's mood and memory of you. Friendship grows with every interaction and unlocks new tricks;
 * hunger creeps back over a few hours, so a visit now and then is noticed.
 */

export type PetAction = 'pet' | 'feed' | 'fetch' | 'dig' | 'dance' | 'nap' | 'gift' | 'come'

export const TRICKS: { id: PetAction; label: string; hearts: number }[] = [
  { id: 'pet', label: 'Pet', hearts: 0 },
  { id: 'feed', label: 'Feed', hearts: 0 },
  { id: 'fetch', label: 'Play fetch', hearts: 0 },
  { id: 'nap', label: 'Nap time', hearts: 0 },
  { id: 'dig', label: 'Find me a memory', hearts: 1 },
  { id: 'dance', label: 'Dance', hearts: 2 },
  { id: 'gift', label: 'Got anything for me?', hearts: 3 },
]

const HOUR = 3_600_000
export const heartsOf = (xp: number) => Math.min(5, Math.floor(Math.sqrt(xp / 2)))
/** 0 = starving, 1 = full. */
export const fullness = (fedAt: number, now = Date.now()) => Math.max(0, 1 - (now - fedAt) / (6 * HOUR))

interface Pet {
  xp: number
  fedAt: number
  giftAt: number
  /** The action menu is open. */
  menu: boolean
  /** What Mochi is doing because you asked. */
  action: PetAction | null
  actionAt: number
  /** Speech bubble. */
  say: string | null
  sayAt: number
  setMenu: (open: boolean) => void
  act: (a: PetAction | null) => void
  speak: (line: string | null) => void
  gain: (xp: number) => void
  feed: () => void
}

export const usePet = create<Pet>()(
  persist(
    (set, get) => ({
      xp: 0,
      fedAt: Date.now() - 3 * HOUR,
      giftAt: 0,
      menu: false,
      action: null,
      actionAt: 0,
      say: null,
      sayAt: 0,
      setMenu: (menu) => set({ menu }),
      act: (action) => set({ action, actionAt: performance.now(), menu: false }),
      speak: (say) => set({ say, sayAt: performance.now() }),
      gain: (n) => {
        const before = heartsOf(get().xp)
        const xp = get().xp + n
        set({ xp })
        const after = heartsOf(xp)
        if (after > before) {
          const unlocked = TRICKS.find((t) => t.hearts === after)
          get().speak(unlocked ? `We're closer now! I learned a new trick: ${unlocked.label.toLowerCase()}.` : 'You are my favourite person.')
        }
      },
      feed: () => set({ fedAt: Date.now() }),
    }),
    { name: 'memory-house-mochi', partialize: (s) => ({ xp: s.xp, fedAt: s.fedAt, giftAt: s.giftAt }) },
  ),
)

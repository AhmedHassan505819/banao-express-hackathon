import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * The pets' moods and memory of you. Friendship grows with every interaction and unlocks new tricks;
 * hunger creeps back over a few hours, so a visit now and then is noticed. Each pet keeps its own.
 */

export type PetKind = 'mochi' | 'dango'
export type PetAction = 'pet' | 'feed' | 'fetch' | 'dig' | 'dance' | 'nap' | 'gift' | 'come'

export const PETS: Record<PetKind, { name: string; blurb: string }> = {
  mochi: { name: 'Mochi', blurb: 'House spirit' },
  dango: { name: 'Dango', blurb: 'Puppy' },
}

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

export interface Bond {
  xp: number
  fedAt: number
  giftAt: number
}
const fresh = (): Bond => ({ xp: 0, fedAt: Date.now() - 3 * HOUR, giftAt: 0 })

interface Pet {
  bond: Record<PetKind, Bond>
  /** Whose action menu is open. */
  menu: PetKind | null
  /** What a pet is doing because you asked. */
  action: PetAction | null
  actionPet: PetKind
  actionAt: number
  /** Speech bubble. */
  say: string | null
  sayPet: PetKind
  sayAt: number
  setMenu: (pet: PetKind | null) => void
  act: (a: PetAction | null, pet?: PetKind) => void
  speak: (line: string | null, pet?: PetKind) => void
  gain: (xp: number, pet: PetKind) => void
  feed: (pet: PetKind) => void
  gave: (pet: PetKind) => void
}

export const usePet = create<Pet>()(
  persist(
    (set, get) => ({
      bond: { mochi: fresh(), dango: fresh() },
      menu: null,
      action: null,
      actionPet: 'mochi',
      actionAt: 0,
      say: null,
      sayPet: 'mochi',
      sayAt: 0,
      setMenu: (menu) => set({ menu }),
      act: (action, pet = 'mochi') => set({ action, actionPet: pet, actionAt: performance.now(), menu: null }),
      speak: (say, pet = 'mochi') => set({ say, sayPet: pet, sayAt: performance.now() }),
      gain: (n, pet) => {
        const b = get().bond[pet]
        const before = heartsOf(b.xp)
        const xp = b.xp + n
        set({ bond: { ...get().bond, [pet]: { ...b, xp } } })
        const after = heartsOf(xp)
        if (after > before) {
          const unlocked = TRICKS.find((t) => t.hearts === after)
          get().speak(unlocked ? `We're closer now! I learned a new trick: ${unlocked.label.toLowerCase()}.` : 'You are my favourite person.', pet)
        }
      },
      feed: (pet) => set({ bond: { ...get().bond, [pet]: { ...get().bond[pet], fedAt: Date.now() } } }),
      gave: (pet) => set({ bond: { ...get().bond, [pet]: { ...get().bond[pet], giftAt: Date.now() } } }),
    }),
    {
      name: 'memory-house-mochi',
      version: 1,
      partialize: (s) => ({ bond: s.bond }),
      // before Dango moved in, Mochi's numbers sat at the top level
      migrate: (old, version) => {
        const o = (old ?? {}) as Partial<Bond> & { bond?: Record<PetKind, Bond> }
        if (version < 1) return { bond: { mochi: { ...fresh(), ...pick(o) }, dango: fresh() } }
        return { bond: o.bond ?? { mochi: fresh(), dango: fresh() } }
      },
      merge: (persisted, current) => {
        const p = persisted as { bond?: Partial<Record<PetKind, Bond>> } | undefined
        return { ...current, bond: { mochi: p?.bond?.mochi ?? fresh(), dango: p?.bond?.dango ?? fresh() } }
      },
    },
  ),
)

function pick(o: Partial<Bond>): Partial<Bond> {
  const out: Partial<Bond> = {}
  if (typeof o.xp === 'number') out.xp = o.xp
  if (typeof o.fedAt === 'number') out.fedAt = o.fedAt
  if (typeof o.giftAt === 'number') out.giftAt = o.giftAt
  return out
}

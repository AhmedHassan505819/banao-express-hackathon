import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * The pets' moods and memory of you. Friendship grows with every interaction and unlocks new tricks;
 * hunger creeps back over a few hours, so a visit now and then is noticed. Each pet keeps its own.
 */

export type PetKind = 'dango' | 'miso'
export type PetAction = 'pet' | 'feed' | 'fetch' | 'dig' | 'dance' | 'nap' | 'gift' | 'come'

export const PETS: Record<PetKind, { name: string; blurb: string }> = {
  dango: { name: 'Dango', blurb: 'Puppy' },
  miso: { name: 'Miso', blurb: 'Kitten' },
}
export const petImage = (kind: PetKind) => `${import.meta.env.BASE_URL}mascot/${kind}.webp`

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
  /** The one pet living in the house. */
  chosen: PetKind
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
  choose: (pet: PetKind) => void
  act: (a: PetAction | null, pet?: PetKind) => void
  speak: (line: string | null, pet?: PetKind) => void
  gain: (xp: number, pet: PetKind) => void
  feed: (pet: PetKind) => void
  gave: (pet: PetKind) => void
}

export const usePet = create<Pet>()(
  persist(
    (set, get) => ({
      chosen: 'dango',
      bond: { dango: fresh(), miso: fresh() },
      menu: null,
      action: null,
      actionPet: 'dango',
      actionAt: 0,
      say: null,
      sayPet: 'dango',
      sayAt: 0,
      setMenu: (menu) => set({ menu }),
      choose: (chosen) => set({ chosen, menu: null, say: null, action: null }),
      act: (action, pet = get().chosen) => set({ action, actionPet: pet, actionAt: performance.now(), menu: null }),
      speak: (say, pet = get().chosen) => set({ say, sayPet: pet, sayAt: performance.now() }),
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
      version: 2,
      partialize: (s) => ({ chosen: s.chosen, bond: s.bond }),
      // Mochi used to be the house pet: whatever friendship you'd built carries over to Dango
      migrate: (old, version) => {
        const o = (old ?? {}) as Partial<Bond> & { bond?: Record<string, Bond>; chosen?: PetKind }
        const was = version < 1 ? { ...fresh(), ...pick(o) } : o.bond?.mochi
        const dango = o.bond?.dango && (!was || o.bond.dango.xp >= was.xp) ? o.bond.dango : { ...fresh(), ...was }
        return { chosen: o.chosen ?? 'dango', bond: { dango, miso: o.bond?.miso ?? fresh() } }
      },
      merge: (persisted, current) => {
        const p = persisted as { chosen?: PetKind; bond?: Partial<Record<PetKind, Bond>> } | undefined
        const chosen = p?.chosen === 'miso' ? 'miso' : 'dango'
        return { ...current, chosen, bond: { dango: p?.bond?.dango ?? fresh(), miso: p?.bond?.miso ?? fresh() } }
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

/** The pet's name, for lines written into the interface. */
export const petName = () => PETS[usePet.getState().chosen].name

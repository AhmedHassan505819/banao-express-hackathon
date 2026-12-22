import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { KIND_INFO, isSealed, type Memory, type MemoryKind, type Thing } from './memories'
import { isMood, MOODS, type MoodId } from './moods'
import { useStore } from './store'
import { VISIT } from './visit'

/**
 * What the house learns about you, and what it does with it. Everything here is simple, explainable
 * rules: no model, no server. It only counts once you've said yes, it's kept in this browser (never
 * in the cloud copy of the house or a share link), and you can see it, switch it off or wipe it
 * from the accessibility and privacy settings.
 *
 * - Which memory to bring back today: the same date in an earlier year first, then something you
 *   haven't opened in a while, preferring the kinds you open most.
 * - How the room feels: its light and music lean on the moods stamped in your diaries this week.
 */

const DAY = 86_400_000

interface Opened {
  n: number
  last: number
}

interface Learn {
  /** null: not asked yet */
  allowed: boolean | null
  /** Let diary moods change the light and music. */
  moodRoom: boolean
  opened: Record<string, Opened>
  kinds: Partial<Record<MemoryKind, number>>
  /** Memories never to bring up unasked. */
  quiet: string[]
  /** The day a memory was last offered, so it's once a day at most. */
  offeredOn: string
  allow: (yes: boolean) => void
  setMoodRoom: (on: boolean) => void
  noteOpened: (m: Memory) => void
  keepQuiet: (id: string) => void
  offered: () => void
  forget: () => void
}

const today = () => new Date().toDateString()
const nothing = { opened: {}, kinds: {} }

export const useLearn = create<Learn>()(
  persist(
    (set, get) => ({
      allowed: null,
      moodRoom: true,
      ...nothing,
      quiet: [],
      offeredOn: '',
      // saying no also wipes whatever was learned before
      allow: (allowed) => set(allowed ? { allowed } : { allowed, ...nothing }),
      setMoodRoom: (moodRoom) => set({ moodRoom }),
      noteOpened: (m) => {
        const { allowed, opened, kinds } = get()
        if (!allowed || VISIT) return
        set({
          opened: { ...opened, [m.id]: { n: (opened[m.id]?.n ?? 0) + 1, last: Date.now() } },
          kinds: { ...kinds, [m.kind]: (kinds[m.kind] ?? 0) + 1 },
        })
      },
      keepQuiet: (id) => set({ quiet: [...new Set([...get().quiet, id])] }),
      offered: () => set({ offeredOn: today() }),
      forget: () => set({ ...nothing, quiet: [], offeredOn: '' }),
    }),
    {
      name: 'memory-house-learned',
      partialize: ({ allowed, moodRoom, opened, kinds, quiet, offeredOn }) => ({ allowed, moodRoom, opened, kinds, quiet, offeredOn }),
    },
  ),
)

useStore.subscribe((s, prev) => {
  if (s.inspecting && s.inspecting !== prev.inspecting && s.memories[s.inspecting]) useLearn.getState().noteOpened(s.memories[s.inspecting])
})

// ------------------------------------------------------------------ which memory to bring back

export interface Recall {
  id: string
  title: string
  /** What's special about it: "On this day, 2 years ago" */
  headline: string
  /** Why this one, in plain words. */
  why: string
  score: number
}

const ago = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`

/** Whole years since `at`, if today is that same date (or within `slack` days of it). */
function anniversary(at: number, now: Date, slack: number) {
  const then = new Date(at)
  for (const years of [now.getFullYear() - then.getFullYear(), now.getFullYear() - then.getFullYear() + 1]) {
    if (years < 1) continue
    const same = new Date(then.getFullYear() + years, then.getMonth(), then.getDate()).getTime()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const off = Math.round(Math.abs(same - midnight) / DAY)
    if (off <= slack) return { years, off }
  }
  return null
}

/** Pages stamped with a hard day are never brought up unasked. */
const heavy = (m: Memory, t: Thing) => m.kind === 'diary' && t.mood === 'rainy'

/** Memories worth bringing back, best first, each with its reason. */
export function recall(memories: Memory[], now = Date.now()): Recall[] {
  const { allowed, opened, kinds, quiet } = useLearn.getState()
  const date = new Date(now)
  const total = Object.values(kinds).reduce((a, b) => a + b, 0)
  const out: Recall[] = []
  for (const m of memories) {
    // locked, sealed and empty memories, and any you asked not to see, are left alone
    if (!m.room || m.vault || isSealed(m) || quiet.includes(m.id)) continue
    const things = m.things.filter((t) => !heavy(m, t))
    if (!things.length) continue
    const base = { id: m.id, title: m.title }

    const day = things.map((t) => anniversary(t.at, date, 3)).filter((a) => !!a).sort((a, b) => a.off - b.off)[0]
    if (day) {
      const exact = day.off === 0
      out.push({
        ...base,
        headline: exact ? `On this day, ${ago(day.years, 'year')}` : `This week, ${ago(day.years, 'year')}`,
        why: exact ? 'You kept something in it on this date.' : 'You kept something in it around this date.',
        score: 100 - day.off * 5,
      })
      continue
    }

    const seen = allowed ? opened[m.id]?.last : undefined
    const days = Math.floor((now - (seen ?? m.createdAt)) / DAY)
    // how much of your opening goes to this kind of memory; nothing is assumed before a few opens
    const taste = allowed && total >= 3 ? (kinds[m.kind] ?? 0) / total : 0
    const kind = KIND_INFO[m.kind].name.toLowerCase()
    const favourite = taste >= 0.4 ? ` You open ${kind === 'diary' ? 'diaries' : kind === 'keepsake box' ? 'keepsake boxes' : `${kind}s`} the most, so I looked there first.` : ''
    out.push({
      ...base,
      headline: days >= 7 ? "It's been a while" : 'From your house',
      why: (seen ? (days < 1 ? 'You opened this one today.' : `You last opened it ${ago(days, 'day')}.`) : days < 1 ? 'You made this today.' : `You made this ${ago(days, 'day')}.`) + favourite,
      score: Math.min(40, days) + taste * 30 - (seen && days < 2 ? 50 : 0),
    })
  }
  return out.sort((a, b) => b.score - a.score)
}

// ------------------------------------------------------------------ how the room feels

/** Days a stamp counts for, and how fast it fades: yesterday's says more than last week's. */
const WINDOW = 7
const HALF_LIFE = 2

export function weekMood(memories: Record<string, Memory>, now = Date.now()): { mood: MoodId; stamps: number } | null {
  const weight: Partial<Record<MoodId, number>> = {}
  const count: Partial<Record<MoodId, number>> = {}
  for (const m of Object.values(memories)) {
    if (m.kind !== 'diary' || m.vault) continue
    for (const t of m.things) {
      const days = (now - t.at) / DAY
      if (!isMood(t.mood) || days > WINDOW || days < -1) continue
      weight[t.mood] = (weight[t.mood] ?? 0) + Math.pow(0.5, Math.max(0, days) / HALF_LIFE)
      count[t.mood] = (count[t.mood] ?? 0) + 1
    }
  }
  const [top] = (Object.entries(weight) as [MoodId, number][]).sort((a, b) => b[1] - a[1])
  return top ? { mood: top[0], stamps: count[top[0]]! } : null
}

/**
 * What each mood does to the room. A hard or tired day gets a softer, warmer room and slower music
 * (company, not a mirror); a bright one gets more sun and a livelier tune.
 */
interface Feel {
  tint: string
  sun: number
  /** the soft light that fills the room */
  fill: number
  /** extra warm glow from the lamps */
  glow: number
  tempo: number
  does: string
}
export const FEEL: Record<MoodId, Feel> = {
  sunny: { tint: '#ffd98a', sun: 1.35, fill: 1.12, glow: 0.6, tempo: 1.08, does: 'more sunlight and a brighter tune' },
  excited: { tint: '#ffb3cf', sun: 1.25, fill: 1.0, glow: 2.2, tempo: 1.18, does: 'rosier light and a livelier tune' },
  cosy: { tint: '#ffb36b', sun: 0.75, fill: 0.62, glow: 4.2, tempo: 0.92, does: 'warm lamplight and an easy tune' },
  tender: { tint: '#ffa9b4', sun: 0.8, fill: 0.72, glow: 3.4, tempo: 0.88, does: 'soft pink light and a gentle tune' },
  rainy: { tint: '#ffbe85', sun: 0.7, fill: 0.55, glow: 4.6, tempo: 0.82, does: 'the lamps turned up warm and a slow, quiet tune' },
  sleepy: { tint: '#b9a8ff', sun: 0.45, fill: 0.5, glow: 1.8, tempo: 0.76, does: 'dim, dusky light and a slow lullaby' },
}

/** The mood the room follows right now, or null if it's off, not allowed or there's nothing to go on. */
export function roomMood() {
  const l = useLearn.getState()
  return l.allowed && l.moodRoom && !VISIT ? weekMood(useStore.getState().memories) : null
}
export function useRoomMood() {
  const memories = useStore((s) => s.memories)
  const on = useLearn((s) => !!s.allowed && s.moodRoom)
  return on && !VISIT ? weekMood(memories) : null
}

export const moodWords = (m: { mood: MoodId; stamps: number }) =>
  `${MOODS[m.mood].label}, from ${m.stamps} diary ${m.stamps === 1 ? 'stamp' : 'stamps'} this week: ${FEEL[m.mood].does}.`

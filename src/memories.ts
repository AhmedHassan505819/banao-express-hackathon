import type { RoomId } from './rooms'

export type MemoryKind = 'box' | 'diary' | 'capsule' | 'frame'

/** One thing kept inside a memory: a note, a diary entry, a letter, a photo (or a photo with a caption). */
export interface Thing {
  id: string
  text: string
  photo?: string // photo id, see photos.ts
  at: number
}

export interface Memory {
  id: string
  kind: MemoryKind
  title: string
  color: string
  room: RoomId | null // null while carried
  slot: number
  createdAt: number
  things: Thing[]
  sealedAt?: number // time capsules only
  unlockAt?: number
}

export const KIND_INFO: Record<
  MemoryKind,
  { name: string; model: 'keepsake_box' | 'diary' | 'time_capsule' | 'photo_frame'; height: number; blurb: string; icon: string; colors: string[]; placeholder: string }
> = {
  box: {
    name: 'Keepsake box',
    model: 'keepsake_box',
    height: 0.55,
    blurb: 'Photos and little notes, kept together.',
    icon: '🎁',
    colors: ['#f4a6b8', '#8ecbff', '#ffd56b', '#b48cf0', '#9be08f'],
    placeholder: 'Summer at the beach',
  },
  diary: {
    name: 'Diary',
    model: 'diary',
    height: 0.1,
    blurb: 'Dated entries, written in your own words.',
    icon: '📔',
    colors: ['#b48cf0', '#f48fb1', '#7fd6c8', '#ff9e7a', '#8ecbff'],
    placeholder: 'Dear diary',
  },
  capsule: {
    name: 'Time capsule',
    model: 'time_capsule',
    height: 0.72,
    blurb: 'Seal letters and photos until a date you choose.',
    icon: '⏳',
    colors: ['#7fd6c8', '#f4a6b8', '#b48cf0', '#ffd56b', '#8ecbff'],
    placeholder: 'Open on my 30th birthday',
  },
  frame: {
    name: 'Photo frame',
    model: 'photo_frame',
    height: 0.5,
    blurb: 'One favourite photo, on display.',
    icon: '🖼️',
    colors: ['#f4a6b8', '#d79b6c', '#fffaf5', '#b48cf0', '#7fd6c8'],
    placeholder: 'Our first trip',
  },
}

export const uid = () => crypto.randomUUID()

export const isSealed = (m: Memory) => m.kind === 'capsule' && !!m.sealedAt
export const isLocked = (m: Memory, now = Date.now()) => isSealed(m) && (m.unlockAt ?? 0) > now

export function splitDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return { days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60 }
}

export const formatDate = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

const DAY = 86_400_000

/** A lived-in palace for first-time visitors (and judges). */
export function demoMemories(now = Date.now()): Record<string, Memory> {
  const list: Memory[] = [
    {
      id: 'demo-diary',
      kind: 'diary',
      title: 'Dear diary',
      color: '#b48cf0',
      room: 'bedroom',
      slot: 0,
      createdAt: now - 40 * DAY,
      things: [
        { id: uid(), at: now - 40 * DAY, text: 'Moved into the new house today. The attic smells like old books and rain. I already love it.' },
        { id: uid(), at: now - 12 * DAY, text: "Found grandma's recipe card tucked inside a cookbook. It's going in a keepsake box so I never lose it." },
        { id: uid(), at: now - 1 * DAY, text: 'Started building a memory palace. Every room holds a different part of my life.' },
      ],
    },
    {
      id: 'demo-beach',
      kind: 'box',
      title: 'Summer at the beach',
      color: '#8ecbff',
      room: 'bedroom',
      slot: 2,
      createdAt: now - 30 * DAY,
      things: [
        { id: uid(), at: now - 30 * DAY, photo: 'demo:sunset', text: 'Last evening of the trip. We stayed until the sky went purple.' },
        { id: uid(), at: now - 29 * DAY, text: 'Seashell count: 23. Sand in shoes: infinite.' },
      ],
    },
    {
      id: 'demo-frame',
      kind: 'frame',
      title: 'Our first trip',
      color: '#d79b6c',
      room: 'bedroom',
      slot: 4,
      createdAt: now - 20 * DAY,
      things: [{ id: uid(), at: now - 20 * DAY, photo: 'demo:mountains', text: 'Three hours uphill for this view. Worth every step.' }],
    },
    {
      id: 'demo-graduation',
      kind: 'capsule',
      title: 'Open on graduation day',
      color: '#b48cf0',
      room: 'living',
      slot: 1,
      createdAt: now - 60 * DAY,
      sealedAt: now - 60 * DAY,
      unlockAt: new Date(new Date(now).getFullYear() + 1, 5, 15).getTime(),
      things: [{ id: uid(), at: now - 60 * DAY, text: 'A letter to future me. No peeking!' }],
    },
    {
      id: 'demo-letters',
      kind: 'box',
      title: 'Letters & tickets',
      color: '#ffd56b',
      room: 'living',
      slot: 4,
      createdAt: now - 15 * DAY,
      things: [
        { id: uid(), at: now - 15 * DAY, photo: 'demo:city', text: 'First time seeing the city lights from the hill.' },
        { id: uid(), at: now - 14 * DAY, text: 'Concert ticket stub. Row F, seat 12. Best night of the year.' },
      ],
    },
    {
      id: 'demo-hackathon',
      kind: 'capsule',
      title: 'Hackathon capsule',
      color: '#7fd6c8',
      room: 'attic',
      slot: 0,
      createdAt: now,
      sealedAt: now,
      unlockAt: now + 90_000, // unlocks 90 seconds after the first visit, so the unlock can be seen live
      things: [
        { id: uid(), at: now, text: 'Hello from the past! If you are reading this, the time capsule kept its promise.' },
        { id: uid(), at: now, photo: 'demo:cake', text: 'Celebration cake for the day we ship.' },
      ],
    },
    {
      id: 'demo-birthday',
      kind: 'frame',
      title: 'Birthday',
      color: '#f4a6b8',
      room: 'attic',
      slot: 2,
      createdAt: now - 5 * DAY,
      things: [{ id: uid(), at: now - 5 * DAY, photo: 'demo:cake', text: 'Candles, cake and too many balloons.' }],
    },
  ]
  return Object.fromEntries(list.map((m) => [m.id, m]))
}

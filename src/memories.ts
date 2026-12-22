import type { RoomId } from './rooms'

export type MemoryKind = 'box' | 'diary' | 'capsule' | 'frame' | 'jar'
export type BoxStyle = 'gift' | 'heart' | 'shoebox' | 'tin' | 'suitcase'
export type ItemModelName =
  | 'keepsake_box'
  | 'heart_box'
  | 'shoebox'
  | 'biscuit_tin'
  | 'suitcase'
  | 'diary'
  | 'time_capsule'
  | 'photo_frame'
  | 'memory_jar'

/** Little keepsake cut-outs that can go inside a box or capsule (public/keepsakes/<id>.webp). */
export const KEEPSAKES = {
  tickets: 'Ticket stubs',
  cinema: 'Cinema ticket',
  letter: 'Sealed letter',
  instant: 'Instant photo',
  photostrip: 'Photo strip',
  cassette: 'Mixtape',
  plush: 'Teddy keyring',
  shell: 'Seashell',
  rose: 'Pressed rose',
  bracelet: 'Friendship bracelet',
  wristband: 'Festival wristband',
  keyring: 'Keyring',
  token: 'Lucky token',
  drawing: 'Childhood drawing',
  hoodie: 'Old hoodie',
  tissue: 'Lipstick kiss',
} as const
export type KeepsakeId = keyof typeof KEEPSAKES
export const keepsakeUrl = (id: KeepsakeId) => `${import.meta.env.BASE_URL}keepsakes/${id}.webp`

/** Where a thing came to rest inside a keepsake box (box-local metres, quaternion). */
export interface Pose {
  p: [number, number, number]
  q: [number, number, number, number]
}

/**
 * One thing kept inside a memory: a note, a diary entry, a letter, a photo, a video, a voice note
 * or a keepsake, with words. What it looks like in a box comes from the media itself.
 */
export interface Thing {
  id: string
  text: string
  photo?: string // photo id, see photos.ts (img:, demo:, asset:)
  video?: string // vid: id, see media.ts
  audio?: string // aud: id, see media.ts
  sticker?: KeepsakeId
  tint?: string // main colour of the photo or video, for tape, labels and glow
  mood?: string // diary entries: an emoji-free mood word, e.g. 'sunny'
  pose?: Pose // keepsake boxes: where it settled
  at: number
}

/** What a thing turns into when it lands in a box. */
export type ThingShape = 'polaroid' | 'film' | 'cassette' | 'note' | 'sticker'
export const shapeOf = (t: Thing): ThingShape =>
  t.video ? 'film' : t.audio ? 'cassette' : t.photo ? 'polaroid' : t.sticker ? 'sticker' : 'note'

/**
 * A lock on a memory, on top of whatever kind it is. Friend and riddle locks keep the memory's
 * contents encrypted (see vault.ts): `cipher` holds its things, and each photo, video or voice
 * note in it is stored as an encrypted copy under "sealed:<id>". A burn lock isn't encrypted: the
 * memory can be read one last time, and is gone once it's closed.
 */
export type Vault =
  | { kind: 'friends'; lockId: string; secret: string; needed: number; question: string; cipher: string; iv: string; blobs: string[]; at: number }
  | { kind: 'riddle'; question: string; salt: string; cipher: string; iv: string; blobs: string[]; at: number }
  | { kind: 'burn'; at: number }
export type VaultKind = Vault['kind']
/** Locked away: its contents can't be read or changed until it's opened. */
export const isVaulted = (m: Pick<Memory, 'vault'>) => !!m.vault && m.vault.kind !== 'burn'

export interface Memory {
  id: string
  kind: MemoryKind
  style?: BoxStyle // keepsake boxes only
  title: string
  color: string
  room: RoomId | null // null while carried
  slot: number
  createdAt: number
  things: Thing[]
  sealedAt?: number // time capsules only
  unlockAt?: number
  vault?: Vault
  /** Made from an idea that ends in a lock: the close-up nudges toward it once something's inside. */
  intent?: VaultKind
  /** Who said yes when a friend lock was opened (kept as a little record). */
  openedWith?: string[]
}

export const KIND_INFO: Record<
  MemoryKind,
  { name: string; model: ItemModelName; height: number; blurb: string; colors: string[]; placeholder: string }
> = {
  box: {
    name: 'Keepsake box',
    model: 'keepsake_box',
    height: 0.55,
    blurb: 'Photos, notes and little keepsakes, kept together.',
    colors: ['#f4a6b8', '#8ecbff', '#ffd56b', '#b48cf0', '#9be08f'],
    placeholder: 'Summer at the beach',
  },
  diary: {
    name: 'Diary',
    model: 'diary',
    height: 0.1,
    blurb: 'Dated entries, written in your own words.',
    colors: ['#b48cf0', '#f48fb1', '#7fd6c8', '#ff9e7a', '#8ecbff'],
    placeholder: 'Dear diary',
  },
  capsule: {
    name: 'Time capsule',
    model: 'time_capsule',
    height: 0.72,
    blurb: 'Seal letters and keepsakes until a date you choose.',
    colors: ['#7fd6c8', '#f4a6b8', '#b48cf0', '#ffd56b', '#8ecbff'],
    placeholder: 'Open on my 30th birthday',
  },
  jar: {
    name: 'Memory jar',
    model: 'memory_jar',
    height: 0.3,
    blurb: 'Voice notes, kept glowing like fireflies.',
    colors: ['#f4a6b8', '#ffd56b', '#7fd6c8', '#b48cf0', '#8ecbff'],
    placeholder: 'Voices I miss',
  },
  frame: {
    name: 'Photo frame',
    model: 'photo_frame',
    height: 0.5,
    blurb: 'One favourite photo, on display.',
    colors: ['#f4a6b8', '#d79b6c', '#fffaf5', '#b48cf0', '#7fd6c8'],
    placeholder: 'Our first trip',
  },
}

/** Keepsake box designs, after the HoarderBox box art (public/boxes/<id>.webp). */
export const BOX_STYLES: Record<BoxStyle, { name: string; model: ItemModelName; height: number; color: string; image?: string }> = {
  gift: { name: 'Gift box', model: 'keepsake_box', height: 0.55, color: '#f4a6b8' },
  heart: { name: 'Heart box', model: 'heart_box', height: 0.3, color: '#f4a6b8', image: 'heart' },
  shoebox: { name: 'Shoebox', model: 'shoebox', height: 0.3, color: '#ffd56b', image: 'shoebox' },
  tin: { name: 'Biscuit tin', model: 'biscuit_tin', height: 0.26, color: '#5d8fd8', image: 'tin' },
  suitcase: { name: 'Suitcase', model: 'suitcase', height: 0.26, color: '#2f7f86', image: 'suitcase' },
}
export const boxImage = (id: string) => `${import.meta.env.BASE_URL}boxes/${id}.webp`

export const modelOf = (m: Pick<Memory, 'kind' | 'style'>) =>
  m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].model : KIND_INFO[m.kind].model
export const heightOf = (m: Pick<Memory, 'kind' | 'style'>) =>
  m.kind === 'box' ? BOX_STYLES[m.style ?? 'gift'].height : KIND_INFO[m.kind].height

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

/** A lived-in palace for first-time visitors (and judges). Slots refer to the room templates in house.ts. */
export function demoMemories(now = Date.now()): Record<string, Memory> {
  const t = (daysAgo: number) => now - daysAgo * DAY
  const thing = (daysAgo: number, text: string, extra: Partial<Thing> = {}): Thing => ({ id: uid(), at: t(daysAgo), text, ...extra })
  const lastYear = new Date(now).setFullYear(new Date(now).getFullYear() - 1) // so there's always an "on this day"
  const list: Memory[] = [
    // bedroom: bed, nightstand, desk, dresser, table, floor
    {
      id: 'demo-diary',
      kind: 'diary',
      title: 'Dear diary',
      color: '#b48cf0',
      room: 'bedroom',
      slot: 0,
      createdAt: t(40),
      things: [
        thing(40, 'Moved into the new house today. The attic smells like old books and rain. I already love it.', { mood: 'excited' }),
        thing(12, "Found grandma's recipe card tucked inside a cookbook. It's going in a keepsake box so I never lose it.", { mood: 'tender' }),
        thing(1, 'Started building a memory palace. Every room holds a different part of my life.', { mood: 'cosy' }),
      ],
    },
    {
      id: 'demo-beach',
      kind: 'box',
      style: 'shoebox',
      title: 'Summer at the beach',
      color: '#8ecbff',
      room: 'bedroom',
      slot: 4,
      createdAt: t(30),
      things: [
        thing(30, 'Last evening of the trip. We stayed until the sky went purple.', { photo: 'demo:sunset' }),
        thing(29, 'Seashell count: 23. This one was the best.', { sticker: 'shell' }),
        thing(29, 'Wristband from the beach party. Never cutting it off. (I cut it off.)', { sticker: 'wristband' }),
      ],
    },
    {
      id: 'demo-mixtapes',
      kind: 'box',
      style: 'heart',
      title: 'Mixtapes',
      color: '#f4a6b8',
      room: 'bedroom',
      slot: 2,
      createdAt: t(18),
      things: [
        thing(18, 'Side A: songs from the road trip. Side B: songs we pretended not to like.', { sticker: 'cassette' }),
        thing(17, 'The bracelet you made me at summer camp.', { sticker: 'bracelet' }),
        { ...thing(0, 'Our song came on and nobody in the car said a word.', { sticker: 'tickets' }), at: lastYear },
      ],
    },
    {
      id: 'demo-frame',
      kind: 'frame',
      title: 'Our first trip',
      color: '#d79b6c',
      room: 'bedroom',
      slot: 3,
      createdAt: t(20),
      things: [thing(20, 'Three hours uphill for this view. Worth every step.', { photo: 'demo:mountains' })],
    },
    // living room: sofa left, sofa right, coffee table, bookshelf, sideboard, armchair, table
    {
      id: 'demo-letters',
      kind: 'box',
      style: 'tin',
      title: 'Letters & tickets',
      color: '#8ecbff',
      room: 'living',
      slot: 2,
      createdAt: t(15),
      things: [
        thing(15, 'Every ticket from every film we saw that year.', { photo: 'asset:photo-tickets.jpg' }),
        thing(14, 'Row F, seat 12. Best night of the year.', { sticker: 'cinema' }),
        thing(13, 'The letter you wrote me before you moved away.', { sticker: 'letter' }),
      ],
    },
    {
      id: 'demo-childhood',
      kind: 'box',
      style: 'suitcase',
      title: 'Childhood',
      color: '#2f7f86',
      room: 'living',
      slot: 0,
      createdAt: t(25),
      things: [
        thing(25, 'My first drawing of our house. I gave it a very big sun.', { sticker: 'drawing' }),
        thing(24, 'Mr. Buttons. He has been to every sleepover since 2009.', { sticker: 'plush' }),
      ],
    },
    {
      id: 'demo-graduation',
      kind: 'capsule',
      title: 'Open on graduation day',
      color: '#b48cf0',
      room: 'living',
      slot: 6,
      createdAt: t(60),
      sealedAt: t(60),
      unlockAt: new Date(new Date(now).getFullYear() + 1, 5, 15).getTime(),
      things: [thing(60, 'A letter to future me. No peeking!', { sticker: 'letter' })],
    },
    {
      id: 'demo-birthday',
      kind: 'frame',
      title: 'Birthday',
      color: '#f4a6b8',
      room: 'living',
      slot: 4,
      createdAt: t(5),
      things: [thing(5, 'Candles, cake and too many balloons.', { photo: 'demo:cake' })],
    },
    // attic: stacked boxes, trunk, bookshelf, rocking chair, floor, two tables
    {
      id: 'demo-hackathon',
      kind: 'capsule',
      title: 'Hackathon capsule',
      color: '#7fd6c8',
      room: 'attic',
      slot: 5,
      createdAt: now,
      sealedAt: now,
      unlockAt: now + 90_000, // unlocks 90 seconds after the first visit, so the unlock can be seen live
      things: [
        thing(0, 'Hello from the past! If you are reading this, the time capsule kept its promise.'),
        thing(0, 'Celebration cake for the day we ship.', { photo: 'demo:cake' }),
      ],
    },
    {
      id: 'demo-keep',
      kind: 'box',
      style: 'gift',
      title: "Things I can't throw away",
      color: '#ffd56b',
      room: 'attic',
      slot: 1,
      createdAt: t(50),
      things: [
        thing(50, 'His hoodie. Still smells like the lake house.', { sticker: 'hoodie' }),
        thing(49, 'The rose from prom, pressed in a dictionary for a year.', { sticker: 'rose' }),
        thing(48, 'Four faces, one tiny booth.', { sticker: 'photostrip' }),
      ],
    },
    // study: desk, two bookshelves, wall shelf, armchair, table, floor
    {
      id: 'demo-ideas',
      kind: 'diary',
      title: 'Ideas notebook',
      color: '#7fd6c8',
      room: 'study',
      slot: 0,
      createdAt: t(9),
      things: [
        thing(9, 'What if every room in a house held a different chapter of your life?'),
        thing(3, 'Time capsules that actually lock. No peeking, not even for me.'),
      ],
    },
    {
      id: 'demo-charms',
      kind: 'box',
      style: 'gift',
      title: 'Lucky charms',
      color: '#b48cf0',
      room: 'study',
      slot: 4,
      createdAt: t(7),
      things: [
        thing(7, 'The token from the arcade where we won nothing at all.', { sticker: 'token' }),
        thing(6, 'Keyring from the trip to the mountains.', { sticker: 'keyring' }),
        thing(6, 'The one photo that came out right.', { sticker: 'instant' }),
      ],
    },
    {
      id: 'demo-city',
      kind: 'frame',
      title: 'City lights',
      color: '#fffaf5',
      room: 'study',
      slot: 5,
      createdAt: t(11),
      things: [thing(11, 'First time seeing the city lights from the hill.', { photo: 'demo:city' })],
    },
  ]
  return Object.fromEntries(list.map((m) => [m.id, m]))
}

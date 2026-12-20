import { petName } from './pet'
import { PALETTES, TEMPLATE_IDS, TEMPLATES, WALLPAPERS, type Cell, type PaletteId, type Room, type Wallpaper } from './house'
import { BOX_STYLES, KEEPSAKES, KIND_INFO, uid, type BoxStyle, type KeepsakeId, type Memory, type MemoryKind } from './memories'
import type { RoomId } from './rooms'

/**
 * Every house starts with a few memory containers already lying about, as if left by whoever lived
 * here before: empty, ready to be filled. New rooms come with one or two of their own.
 */

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]
const shuffle = <T,>(list: T[]) => {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[list[i], list[j]] = [list[j], list[i]]
  }
  return list
}

const NAMES: Record<MemoryKind, string[]> = {
  box: ['A dusty shoebox', 'Someone left this box', 'The keepsake box', 'Odds and ends', 'Little treasures', 'Box of almost-forgotten things'],
  diary: ['A blank diary', 'Notebook, unopened', 'Pages for later', 'Dear diary'],
  capsule: ['An empty time capsule', 'For future me', 'Open someday'],
  frame: ['An empty frame', 'Waiting for a photo', 'Favourite moment'],
  jar: ['An empty jar', 'Voices to keep', 'A jar for fireflies'],
}

// boxes turn up most often; the rest now and then
const BAG: MemoryKind[] = ['box', 'box', 'box', 'jar', 'diary', 'frame', 'capsule']

function container(kind: MemoryKind, room: RoomId, slot: number, now: number): Memory {
  const style: BoxStyle | undefined = kind === 'box' ? pick(Object.keys(BOX_STYLES) as BoxStyle[]) : undefined
  const color = kind === 'box' && Math.random() < 0.5 ? BOX_STYLES[style!].color : pick(KIND_INFO[kind].colors)
  return { id: uid(), kind, ...(style ? { style } : {}), title: pick(NAMES[kind]), color, room, slot, createdAt: now, things: [] }
}

/**
 * Pick `count` free spots spread around the room: each next spot is the one furthest from every
 * spot already used, so memories end up on different walls instead of in one corner.
 */
export function spreadSlots(room: Room, taken: Set<number>, count: number): number[] {
  const slots = TEMPLATES[room.template].slots
  const free = shuffle(slots.map((_, i) => i).filter((i) => !taken.has(i)))
  const used = [...taken]
  const out: number[] = []
  const dist = (a: number, b: number) => Math.hypot(slots[a].pos[0] - slots[b].pos[0], slots[a].pos[2] - slots[b].pos[2])
  while (out.length < count && free.length) {
    let best = 0
    if (used.length) {
      let far = -1
      free.forEach((f, i) => {
        const d = Math.min(...used.map((u) => dist(f, u))) + Math.random() * 0.4 // a little jitter keeps it from looking planned
        if (d > far) (far = d), (best = i)
      })
    }
    const [slot] = free.splice(best, 1)
    out.push(slot)
    used.push(slot)
  }
  return out
}

/** Scatter `count` empty containers over free spots in a room, spread out. */
export function scatter(room: Room, taken: Set<number>, count: number, kinds: MemoryKind[] = []): Memory[] {
  const now = Date.now()
  return spreadSlots(room, taken, count).map((slot, i) => {
    taken.add(slot)
    return container(kinds[i] ?? pick(BAG), room.id, slot, now)
  })
}

/** A new house: the pet's welcome box, then a handful of empty containers. */
export function starterMemories(room: Room, name: string): Record<string, Memory> {
  const taken = new Set<number>()
  const now = Date.now()
  const [welcomeSlot] = spreadSlots(room, taken, 1)
  taken.add(welcomeSlot)
  const sticker = pick(['letter', 'instant', 'shell', 'token', 'rose', 'drawing'] as KeepsakeId[])
  const welcome: Memory = {
    id: uid(),
    kind: 'box',
    style: 'gift',
    title: 'Welcome home',
    color: '#f4a6b8',
    room: room.id,
    slot: welcomeSlot,
    createdAt: now,
    things: [
      {
        id: uid(),
        at: now,
        text: `Welcome home${name ? `, ${name}` : ''}! This box is yours. Drop in photos, voice notes and little things you want to keep. Love, ${petName()}`,
      },
      { id: uid(), at: now, text: `A ${KEEPSAKES[sticker].toLowerCase()}, to get you started.`, sticker },
    ],
  }
  const rest = scatter(room, taken, 3, shuffle(['box', 'jar', pick(['diary', 'frame', 'capsule'] as MemoryKind[])]))
  return Object.fromEntries([welcome, ...rest].map((m) => [m.id, m]))
}

// the first room sits at [0, 0]; the other two join it in a line or an L
const SHAPES: Cell[][] = [
  [[1, 0], [2, 0]],
  [[1, 0], [1, -1]],
  [[1, 0], [0, -1]],
  [[-1, 0], [1, 0]],
  [[0, -1], [1, -1]],
  [[1, 0], [1, 1]],
]

/**
 * A new house: the room the visitor chose, plus two more of other kinds in their own colours,
 * every room already holding a few containers spread around it.
 */
export function startingHouse(first: Room, name: string): { rooms: Record<string, Room>; memories: Record<string, Memory> } {
  const kinds = shuffle(TEMPLATE_IDS.filter((t) => t !== first.template)).slice(0, 2)
  const palettes = shuffle((Object.keys(PALETTES) as PaletteId[]).filter((p) => p !== first.palette))
  const papers = Object.keys(WALLPAPERS) as Wallpaper[]
  const cells = pick(SHAPES)
  const rooms: Room[] = [
    first,
    ...kinds.map((template, i) => ({
      id: uid(),
      name: TEMPLATES[template].name,
      template,
      cell: cells[i],
      palette: palettes[i],
      wallpaper: pick(papers),
    })),
  ]
  const memories: Record<string, Memory> = starterMemories(first, name)
  for (const room of rooms.slice(1)) {
    const found = scatter(room, new Set(), 3, shuffle(['box', pick(['jar', 'diary'] as MemoryKind[]), pick(['frame', 'capsule', 'box'] as MemoryKind[])]))
    for (const m of found) memories[m.id] = m
  }
  return { rooms: Object.fromEntries(rooms.map((r) => [r.id, r])), memories }
}

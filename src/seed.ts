import { TEMPLATES, type Room } from './house'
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

/** Scatter `count` empty containers over free spots in a room. */
export function scatter(room: Room, taken: Set<number>, count: number, kinds: MemoryKind[] = []): Memory[] {
  const now = Date.now()
  const free = shuffle(TEMPLATES[room.template].slots.map((_, i) => i).filter((i) => !taken.has(i)))
  const out: Memory[] = []
  for (let i = 0; i < count && i < free.length; i++) {
    out.push(container(kinds[i] ?? pick(BAG), room.id, free[i], now))
    taken.add(free[i])
  }
  return out
}

/** A new house: Mochi's welcome box, then a handful of empty containers. */
export function starterMemories(room: Room, name: string): Record<string, Memory> {
  const taken = new Set<number>()
  const now = Date.now()
  const slots = shuffle(TEMPLATES[room.template].slots.map((_, i) => i))
  const welcomeSlot = slots[0]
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
        text: `Welcome home${name ? `, ${name}` : ''}! This box is yours. Drop in photos, voice notes and little things you want to keep. Love, Mochi`,
      },
      { id: uid(), at: now, text: `A ${KEEPSAKES[sticker].toLowerCase()}, to get you started.`, sticker },
    ],
  }
  const rest = scatter(room, taken, 3, shuffle(['box', 'jar', pick(['diary', 'frame', 'capsule'] as MemoryKind[])]))
  return Object.fromEntries([welcome, ...rest].map((m) => [m.id, m]))
}

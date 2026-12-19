import type { Decor, DoorDef, RoomId, SlotDef, Vec3, Wall } from './rooms'

/**
 * The house is a grid of rooms. Each room is built from a template (furniture and memory spots,
 * laid out with the window on the north wall), then turned so the window faces outside.
 * Doors appear wherever two rooms touch.
 */

export type TemplateId = 'bedroom' | 'living' | 'attic' | 'study' | 'library' | 'sunroom'
export type PaletteId = 'rose' | 'mint' | 'honey' | 'sky' | 'lavender' | 'peach'
export type Wallpaper = 'dots' | 'stripes' | 'diamonds' | 'gingham'
export type Cell = [number, number] // x = east, y = south

export interface Room {
  id: RoomId
  name: string
  template: TemplateId
  cell: Cell
  palette: PaletteId
  wallpaper: Wallpaper
}

export interface Palette {
  name: string
  wall: string
  floor: string
  ceiling: string
  accent: string
  glow: string // light seen through an open door into this room
}

export const PALETTES: Record<PaletteId, Palette> = {
  rose: { name: 'Rose', wall: '#ffe4ec', floor: '#d4a982', ceiling: '#fff6f9', accent: '#f48fb1', glow: '#ffd6e4' },
  mint: { name: 'Mint', wall: '#e3f4e8', floor: '#b98d6a', ceiling: '#f7fff9', accent: '#7fcf8e', glow: '#d9ffe2' },
  honey: { name: 'Honey', wall: '#f1e4cf', floor: '#9a7461', ceiling: '#fbf3e6', accent: '#ffb54d', glow: '#ffe6bf' },
  sky: { name: 'Sky', wall: '#e2eefc', floor: '#c49a74', ceiling: '#f6faff', accent: '#6fa8e8', glow: '#d6e8ff' },
  lavender: { name: 'Lavender', wall: '#eee6fb', floor: '#a9806a', ceiling: '#faf7ff', accent: '#a98be8', glow: '#e6dcff' },
  peach: { name: 'Peach', wall: '#ffe9dc', floor: '#c79a72', ceiling: '#fff8f2', accent: '#ff9e7a', glow: '#ffe1d1' },
}

export const WALLPAPERS: Record<Wallpaper, string> = {
  dots: 'Polka dots',
  stripes: 'Stripes',
  diamonds: 'Diamonds',
  gingham: 'Gingham',
}

interface Template {
  name: string
  blurb: string
  palette: PaletteId
  wallpaper: Wallpaper
  beams?: boolean
  decor: Decor[]
  slots: SlotDef[]
}

const W = 3.97 // flush against a wall, clear of the skirting board
const FACE = { north: 0, south: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 }
const SHELF = 1.8 // top of a bookshelf
const SHELF_IN = W - 0.18

// The desk-under-the-window corner shared by the study, library and bedroom.
const writingDesk: Decor[] = [
  { model: 'desk', pos: [-0.8, 0, -W], rot: FACE.north },
  { model: 'chair', pos: [-0.9, 0, -2.75], rot: Math.PI },
  { model: 'desk_lamp', pos: [-1.3, 0.76, -3.72] },
]
const deskSlot: SlotDef = { pos: [-0.4, 0.76, -3.66], scale: 0.75 }

export const TEMPLATES: Record<TemplateId, Template> = {
  bedroom: {
    name: 'Bedroom',
    blurb: 'Bed, nightstands, a desk under the window',
    palette: 'rose',
    wallpaper: 'dots',
    decor: [
      { model: 'bed', pos: [-W, 0, 1.5], rot: FACE.west },
      { model: 'nightstand', pos: [-W, 0, 2.85], rot: FACE.west },
      { model: 'nightstand', pos: [-W, 0, 0.15], rot: FACE.west },
      { model: 'desk_lamp', pos: [-3.74, 0.56, 0.15] },
      { model: 'string_lights', pos: [-W, 3.05, 1.5], rot: FACE.west },
      { model: 'wardrobe', pos: [W, 0, -2.2], rot: FACE.east },
      { model: 'wall_clock', pos: [W, 2.35, -0.2], rot: FACE.east },
      { model: 'dresser', pos: [1.5, 0, W], rot: FACE.south },
      { model: 'wall_frames', pos: [1.5, 1.28, W], rot: FACE.south },
      { model: 'desk', pos: [-0.8, 0, -W], rot: FACE.north },
      { model: 'chair', pos: [-0.9, 0, -2.75], rot: Math.PI },
      { model: 'books_stack', pos: [-1.2, 0.76, -3.7] },
      { model: 'plant_tall', pos: [3.4, 0, -3.45] },
      { model: 'plant', pos: [-3.45, 0, -3.45] },
      { model: 'floor_lamp', pos: [3.45, 0, 3.45] },
    ],
    slots: [
      { pos: [-2.6, 0.64, 1.5], scale: 0.9 }, // on the bed
      { pos: [-3.76, 0.56, 2.85], scale: 0.75 }, // nightstand
      deskSlot,
      { pos: [1.25, 0.92, 3.72], scale: 0.75 }, // dresser
      { pos: [2.3, 0.8, 0], table: true },
      { pos: [-0.2, 0, 3.3] }, // floor
    ],
  },
  living: {
    name: 'Living room',
    blurb: 'Sofa, coffee table, armchair and bookshelves',
    palette: 'mint',
    wallpaper: 'stripes',
    decor: [
      { model: 'sofa', pos: [1.4, 0, W], rot: FACE.south },
      { model: 'wall_frames', pos: [1.4, 1.28, W], rot: FACE.south },
      { model: 'coffee_table', pos: [1.4, 0, 2.0] },
      { model: 'armchair', pos: [W, 0, -1.3], rot: FACE.east },
      { model: 'floor_lamp', pos: [3.5, 0, -2.45] },
      { model: 'string_lights', pos: [W, 3.05, -1.5], rot: FACE.east },
      { model: 'bookshelf', pos: [-W, 0, 1.2], rot: FACE.west },
      { model: 'bookshelf', pos: [-W, 0, 2.6], rot: FACE.west },
      { model: 'wall_clock', pos: [-W, 2.5, 1.9], rot: FACE.west },
      { model: 'dresser', pos: [-0.8, 0, -W], rot: FACE.north },
      { model: 'plant_tall', pos: [-3.4, 0, -3.4] },
      { model: 'plant', pos: [3.45, 0, -3.5] },
    ],
    slots: [
      { pos: [0.95, 0.61, 3.37], scale: 0.85 }, // sofa, left seat
      { pos: [1.85, 0.61, 3.37], scale: 0.85 }, // sofa, right seat
      { pos: [1.7, 0.425, 2.0], scale: 0.8 }, // coffee table
      { pos: [-SHELF_IN, SHELF, 1.2], scale: 0.7 }, // bookshelf top
      { pos: [-0.5, 0.92, -3.72], scale: 0.75 }, // sideboard under the window
      { pos: [3.42, 0.54, -1.3], scale: 0.8 }, // armchair
      { pos: [-2.0, 0.8, -2.2], table: true },
    ],
  },
  attic: {
    name: 'Attic',
    blurb: 'Old trunk, stacked boxes, a rocking chair',
    palette: 'honey',
    wallpaper: 'diamonds',
    beams: true,
    decor: [
      { model: 'attic_boxes', pos: [-W, 0, 1.4], rot: FACE.west },
      { model: 'wall_clock', pos: [-W, 2.3, -0.1], rot: FACE.west },
      { model: 'trunk', pos: [1.2, 0, W], rot: FACE.south },
      { model: 'string_lights', pos: [1.6, 3.05, W], rot: FACE.south },
      { model: 'bookshelf', pos: [W, 0, -2.6], rot: FACE.east },
      { model: 'rocking_chair', pos: [2.2, 0, 0.9], rot: Math.PI },
      { model: 'books_stack', pos: [3.3, 0, 0.3] },
      { model: 'floor_cushions', pos: [-1.9, 0, -2.3] },
      { model: 'floor_lamp', pos: [-3.45, 0, -3.45] },
      { model: 'plant', pos: [3.45, 0, 3.45] },
    ],
    slots: [
      { pos: [-3.64, 0.9, 1.64], scale: 0.8 }, // on the stacked boxes
      { pos: [1.2, 0.5, 3.72], scale: 0.8 }, // trunk
      { pos: [SHELF_IN, SHELF, -2.6], scale: 0.7 }, // bookshelf top
      { pos: [2.2, 0.52, 0.49], scale: 0.75 }, // rocking chair
      { pos: [-0.8, 0, -3.3] }, // floor under the window
      { pos: [0, 0.8, 2.6], table: true },
      { pos: [2.9, 0.8, -0.9], table: true },
    ],
  },
  study: {
    name: 'Study',
    blurb: 'Writing desk, bookshelves, a reading chair',
    palette: 'sky',
    wallpaper: 'gingham',
    decor: [
      ...writingDesk,
      { model: 'globe', pos: [-0.95, 0.76, -3.78] },
      { model: 'bookshelf', pos: [-W, 0, 0.4], rot: FACE.west },
      { model: 'bookshelf', pos: [-W, 0, 1.75], rot: FACE.west },
      { model: 'wall_clock', pos: [-W, 2.45, 1.1], rot: FACE.west },
      { model: 'armchair', pos: [W, 0, -1.3], rot: FACE.east },
      { model: 'wall_shelf', pos: [W, 1.55, -1.3], rot: FACE.east },
      { model: 'floor_lamp', pos: [3.5, 0, -2.45] },
      { model: 'wall_frames', pos: [1.6, 1.3, W], rot: FACE.south },
      { model: 'floor_cushions', pos: [1.6, 0, 3.0] },
      { model: 'plant_tall', pos: [3.4, 0, 3.4] },
      { model: 'books_stack', pos: [-3.3, 0, 3.3] },
      { model: 'plant', pos: [-3.45, 0, -3.45] },
    ],
    slots: [
      deskSlot,
      { pos: [-SHELF_IN, SHELF, 0.4], scale: 0.7 },
      { pos: [-SHELF_IN, SHELF, 1.75], scale: 0.7 },
      { pos: [3.85, 1.57, -1.02], scale: 0.6 }, // wall shelf
      { pos: [3.42, 0.54, -1.3], scale: 0.8 }, // armchair
      { pos: [1.6, 0.8, -1.9], table: true },
      { pos: [0.2, 0, 3.3] }, // floor
    ],
  },
  library: {
    name: 'Library',
    blurb: 'Walls of books and a quiet armchair',
    palette: 'lavender',
    wallpaper: 'stripes',
    decor: [
      ...writingDesk,
      { model: 'globe', pos: [-0.95, 0.76, -3.78] },
      { model: 'bookshelf', pos: [-W, 0, -0.25], rot: FACE.west },
      { model: 'bookshelf', pos: [-W, 0, 1.05], rot: FACE.west },
      { model: 'bookshelf', pos: [-W, 0, 2.35], rot: FACE.west },
      { model: 'bookshelf', pos: [-0.25, 0, W], rot: FACE.south },
      { model: 'bookshelf', pos: [1.05, 0, W], rot: FACE.south },
      { model: 'bookshelf', pos: [2.35, 0, W], rot: FACE.south },
      { model: 'bookshelf', pos: [W, 0, -2.9], rot: FACE.east },
      { model: 'bookshelf', pos: [W, 0, -1.6], rot: FACE.east },
      { model: 'armchair', pos: [W, 0, -0.1], rot: FACE.east },
      { model: 'floor_lamp', pos: [2.75, 0, 0.6] },
      { model: 'wall_clock', pos: [-3.1, 2.4, -W], rot: FACE.north },
      { model: 'plant_tall', pos: [3.45, 0, 3.45] },
      { model: 'books_stack', pos: [-3.3, 0, -3.35] },
    ],
    slots: [
      deskSlot,
      { pos: [-SHELF_IN, SHELF, -0.25], scale: 0.7 },
      { pos: [-SHELF_IN, SHELF, 2.35], scale: 0.7 },
      { pos: [1.05, SHELF, SHELF_IN], scale: 0.7 },
      { pos: [SHELF_IN, SHELF, -2.9], scale: 0.7 },
      { pos: [3.42, 0.54, -0.1], scale: 0.8 }, // armchair
      { pos: [-1.6, 0.8, 1.6], table: true },
    ],
  },
  sunroom: {
    name: 'Sunroom',
    blurb: 'Plants everywhere and two cosy armchairs',
    palette: 'peach',
    wallpaper: 'gingham',
    decor: [
      { model: 'armchair', pos: [-0.8, 0, 2.3], rot: Math.PI / 2 },
      { model: 'coffee_table', pos: [0.8, 0, 2.3] },
      { model: 'armchair', pos: [2.4, 0, 2.3], rot: -Math.PI / 2 },
      { model: 'string_lights', pos: [1.0, 3.05, W], rot: FACE.south },
      { model: 'wall_shelf', pos: [-W, 1.5, 1.8], rot: FACE.west },
      { model: 'wall_frames', pos: [W, 1.3, -1.5], rot: FACE.east },
      { model: 'floor_cushions', pos: [-2.2, 0, 0.6] },
      { model: 'plant_tall', pos: [-3.4, 0, -3.4] },
      { model: 'plant_tall', pos: [3.4, 0, -3.4] },
      { model: 'plant_tall', pos: [3.4, 0, 3.4] },
      { model: 'plant', pos: [-3.45, 0, 3.45] },
      { model: 'plant', pos: [-3.45, 0, -0.1] },
      { model: 'plant', pos: [0.75, 0, -3.5] },
    ],
    slots: [
      { pos: [1.0, 0.425, 2.3], scale: 0.8 }, // coffee table
      { pos: [-0.25, 0.54, 2.3], scale: 0.8 }, // armchair
      { pos: [1.85, 0.54, 2.3], scale: 0.8 }, // armchair
      { pos: [-3.85, 1.52, 1.52], scale: 0.6 }, // wall shelf
      { pos: [-2.1, 0.8, -2.3], table: true },
      { pos: [2.3, 0.8, -1.6], table: true },
      { pos: [-0.8, 0, -3.3] }, // floor under the window
    ],
  },
}

export const TEMPLATE_IDS = Object.keys(TEMPLATES) as TemplateId[]
export const MAX_ROOMS = 9

/** The furnished demo house: what first-time visitors (and judges) walk into. */
export function demoHouse(): Record<RoomId, Room> {
  const list: Room[] = [
    { id: 'bedroom', name: 'Bedroom', template: 'bedroom', cell: [0, 0], palette: 'rose', wallpaper: 'dots' },
    { id: 'living', name: 'Living room', template: 'living', cell: [1, 0], palette: 'mint', wallpaper: 'stripes' },
    { id: 'attic', name: 'Attic', template: 'attic', cell: [1, -1], palette: 'honey', wallpaper: 'diamonds' },
    { id: 'study', name: 'Study', template: 'study', cell: [2, 0], palette: 'sky', wallpaper: 'gingham' },
  ]
  return Object.fromEntries(list.map((r) => [r.id, r]))
}

// ------------------------------------------------------------------ layout

export const WALL_ORDER: Wall[] = ['north', 'east', 'south', 'west']
export const STEP: Record<Wall, Cell> = { north: [0, -1], east: [1, 0], south: [0, 1], west: [-1, 0] }

export const cellKey = ([x, y]: Cell) => `${x},${y}`

export function neighbour(rooms: Record<RoomId, Room>, cell: Cell, wall: Wall) {
  const [dx, dy] = STEP[wall]
  return Object.values(rooms).find((r) => r.cell[0] === cell[0] + dx && r.cell[1] === cell[1] + dy)
}

export interface RoomLayout {
  room: Room
  palette: Palette
  beams: boolean
  window: Wall
  doors: DoorDef[]
  slots: SlotDef[]
  decor: Decor[]
}

const round = (n: number) => Math.round(n * 1000) / 1000

/** Turn a template-space point by -k quarter turns about the room centre (north -> east -> south -> west). */
function turn([x, y, z]: Vec3, k: number): Vec3 {
  const a = (-k * Math.PI) / 2
  return [round(x * Math.cos(a) + z * Math.sin(a)), y, round(-x * Math.sin(a) + z * Math.cos(a))]
}

const cache = new WeakMap<object, Map<RoomId, RoomLayout>>()

/** Everything needed to build one room: its doors, where the window goes and its turned furniture and spots. */
export function layoutRoom(rooms: Record<RoomId, Room>, id: RoomId): RoomLayout | null {
  const room = rooms[id]
  if (!room) return null
  let byId = cache.get(rooms)
  if (!byId) cache.set(rooms, (byId = new Map()))
  const hit = byId.get(id)
  if (hit) return hit

  const doors: DoorDef[] = []
  for (const wall of WALL_ORDER) {
    const n = neighbour(rooms, room.cell, wall)
    if (n) doors.push({ to: n.id, wall })
  }
  // put the window on the first outside wall, starting from the template's own (north)
  const k = Math.max(0, WALL_ORDER.findIndex((w) => !doors.some((d) => d.wall === w)))
  const t = TEMPLATES[room.template]
  const layout: RoomLayout = {
    room,
    palette: PALETTES[room.palette],
    beams: !!t.beams,
    window: WALL_ORDER[k],
    doors,
    slots: t.slots.map((s) => ({ ...s, pos: turn(s.pos, k) })),
    decor: t.decor.map((d) => ({ ...d, pos: turn(d.pos, k), rot: (d.rot ?? 0) - (k * Math.PI) / 2 })),
  }
  byId.set(id, layout)
  return layout
}

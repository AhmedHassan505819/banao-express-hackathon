export type RoomId = 'bedroom' | 'living' | 'attic'
export type Wall = 'north' | 'south' | 'east' | 'west'
export type Vec3 = [number, number, number]

/** Blender model file names (public/models/<name>.glb). */
export type DecorModel = 'bed' | 'sofa' | 'bookshelf' | 'plant' | 'floor_lamp' | 'attic_boxes'

/** A spot where a memory can rest. `table` draws a side table under it; `scale` shrinks items on small surfaces. */
export interface SlotDef {
  pos: Vec3
  table?: boolean
  scale?: number
}

/** Furniture: back at local z = 0 facing +z, so `rot` turns it to face into the room. */
export interface Decor {
  model: DecorModel
  pos: Vec3
  rot?: number
}

export interface DoorDef {
  to: RoomId
  wall: Wall
}

export interface RoomDef {
  id: RoomId
  name: string
  wall: string
  floor: string
  ceiling: string
  accent: string
  glow: string // light seen through an open door into this room
  window: Wall
  doors: DoorDef[]
  slots: SlotDef[]
  wallpaper: 'dots' | 'stripes' | 'diamonds'
  beams?: boolean
  decor: Decor[]
}

export const ROOM_HALF = 4 // rooms are 8 x 8
export const ROOM_HEIGHT = 3.6

/** Position on the wall plane plus the Y rotation that makes local +Z point into the room. */
export const WALLS: Record<Wall, { pos: Vec3; rot: number }> = {
  north: { pos: [0, 0, -ROOM_HALF], rot: 0 },
  south: { pos: [0, 0, ROOM_HALF], rot: Math.PI },
  east: { pos: [ROOM_HALF, 0, 0], rot: -Math.PI / 2 },
  west: { pos: [-ROOM_HALF, 0, 0], rot: Math.PI / 2 },
}

const W = ROOM_HALF - 0.03 // flush against a wall, clear of the skirting board
const FACE = { north: 0, south: Math.PI, east: -Math.PI / 2, west: Math.PI / 2 }

const corners: SlotDef[] = [
  { pos: [-2.6, 0.8, -2.6], table: true },
  { pos: [2.6, 0.8, -2.6], table: true },
  { pos: [2.6, 0.8, 2.6], table: true },
  { pos: [-2.6, 0.8, 2.6], table: true },
]
const SHELF_TOP = 1.8
const SHELF_IN = W - 0.18

export const ROOMS: Record<RoomId, RoomDef> = {
  bedroom: {
    id: 'bedroom',
    name: 'Bedroom',
    wall: '#ffe4ec',
    floor: '#d4a982',
    ceiling: '#fff6f9',
    accent: '#f48fb1',
    glow: '#ffd6e4',
    window: 'north',
    doors: [{ to: 'living', wall: 'east' }],
    wallpaper: 'dots',
    slots: [
      ...corners,
      { pos: [0, SHELF_TOP, SHELF_IN], scale: 0.7 }, // bookshelf top
      { pos: [-2.45, 0.64, 0.3], scale: 0.9 }, // on the bed
      { pos: [-0.55, 0, -3.3] }, // floor under the window
    ],
    decor: [
      { model: 'bed', pos: [-W, 0, 0], rot: FACE.west },
      { model: 'bookshelf', pos: [0, 0, W], rot: FACE.south },
      { model: 'floor_lamp', pos: [-1.6, 0, -3.55] },
      { model: 'plant', pos: [1.6, 0, -3.55] },
    ],
  },
  living: {
    id: 'living',
    name: 'Living Room',
    wall: '#e3f4e8',
    floor: '#b98d6a',
    ceiling: '#f7fff9',
    accent: '#7fcf8e',
    glow: '#d9ffe2',
    window: 'south',
    doors: [
      { to: 'bedroom', wall: 'west' },
      { to: 'attic', wall: 'north' },
    ],
    wallpaper: 'stripes',
    slots: [
      ...corners,
      { pos: [-0.45, 0.61, 3.37], scale: 0.85 }, // sofa, left seat
      { pos: [0.45, 0.61, 3.37], scale: 0.85 }, // sofa, right seat
      { pos: [SHELF_IN, SHELF_TOP, 0], scale: 0.7 }, // bookshelf top
    ],
    decor: [
      { model: 'sofa', pos: [0, 0, W], rot: FACE.south },
      { model: 'bookshelf', pos: [W, 0, 0], rot: FACE.east },
      { model: 'plant', pos: [-3.5, 0, 1.6] },
      { model: 'floor_lamp', pos: [1.75, 0, 3.5] },
    ],
  },
  attic: {
    id: 'attic',
    name: 'Attic',
    wall: '#f1e4cf',
    floor: '#9a7461',
    ceiling: '#fbf3e6',
    accent: '#ffb54d',
    glow: '#ffe6bf',
    window: 'east',
    doors: [{ to: 'living', wall: 'south' }],
    wallpaper: 'diamonds',
    beams: true,
    slots: [
      ...corners,
      { pos: [-3.64, 0.9, 0.44], scale: 0.8 }, // on the stacked boxes
      { pos: [0, SHELF_TOP, -SHELF_IN], scale: 0.7 }, // bookshelf top
      { pos: [3.2, 0, -0.9] }, // floor by the window
    ],
    decor: [
      { model: 'attic_boxes', pos: [-W, 0, 0.2], rot: FACE.west },
      { model: 'bookshelf', pos: [0, 0, -W], rot: FACE.north },
      { model: 'floor_lamp', pos: [-1.55, 0, -3.55] },
      { model: 'plant', pos: [3.5, 0, 1.6] },
    ],
  },
}

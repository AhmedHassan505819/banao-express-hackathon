export type RoomId = string
export type Wall = 'north' | 'south' | 'east' | 'west'
export type Vec3 = [number, number, number]

/** Blender model file names (public/models/<name>.glb) used as furniture. */
export type DecorModel =
  | 'bed'
  | 'sofa'
  | 'bookshelf'
  | 'plant'
  | 'plant_tall'
  | 'floor_lamp'
  | 'attic_boxes'
  | 'nightstand'
  | 'desk'
  | 'chair'
  | 'armchair'
  | 'coffee_table'
  | 'wardrobe'
  | 'dresser'
  | 'wall_frames'
  | 'wall_clock'
  | 'wall_shelf'
  | 'string_lights'
  | 'trunk'
  | 'rocking_chair'
  | 'floor_cushions'
  | 'books_stack'
  | 'globe'
  | 'desk_lamp'
  | 'pendant_lamp'
  | 'hanging_plant'
  | 'corkboard'
  | 'mirror'
  | 'bunting'
  | 'tea_set'
  | 'vase_flowers'
  | 'candles'
  | 'radio'
  | 'cactus'
  | 'teddy'
  | 'slippers'
  | 'lantern'
  | 'stack_crates'
  | 'fireplace'
  | 'bench'
  | 'record_player'
  | 'easel'
  | 'coat_rack'
  | 'blanket_ladder'
  | 'bean_bag'
  | 'pouf'
  | 'mochi_bed'
  | 'guitar'
  | 'rug_round'
  | 'rug_rect'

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

export const ROOM_HALF = 4 // rooms are 8 x 8
export const ROOM_HEIGHT = 3.6

/** Position on the wall plane plus the Y rotation that makes local +Z point into the room. */
export const WALLS: Record<Wall, { pos: Vec3; rot: number }> = {
  north: { pos: [0, 0, -ROOM_HALF], rot: 0 },
  south: { pos: [0, 0, ROOM_HALF], rot: Math.PI },
  east: { pos: [ROOM_HALF, 0, 0], rot: -Math.PI / 2 },
  west: { pos: [-ROOM_HALF, 0, 0], rot: Math.PI / 2 },
}

/**
 * Doors and windows sit off-centre, at these wall-local x offsets, so every wall keeps
 * a long clear stretch for furniture. Templates keep the door zone of every wall free,
 * which is what lets a door appear on any wall.
 */
export const DOOR_X = 2.0
export const WIN_X = -0.8

/** World position of a point `x` along a wall (wall-local), `inset` metres into the room. */
export function onWall(wall: Wall, x: number, inset = 0): Vec3 {
  const { pos, rot } = WALLS[wall]
  return [pos[0] + x * Math.cos(rot) + inset * Math.sin(rot), 0, pos[2] - x * Math.sin(rot) + inset * Math.cos(rot)]
}

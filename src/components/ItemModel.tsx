import type { ItemKind } from '../rooms'
import { Model, type ModelName } from './Model'

const FILES: Record<ItemKind, ModelName> = {
  box: 'keepsake_box',
  diary: 'diary',
  capsule: 'time_capsule',
}

/** Blender-made prop for an item; base sits at y = 0. */
export function ItemModel({ kind }: { kind: ItemKind }) {
  return <Model name={FILES[kind]} />
}

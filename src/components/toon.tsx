import { Outlines } from '@react-three/drei'
import type { Texture } from 'three'

export const INK = '#3a2a4a'

/** Painted surface: soft, slightly rough, lit physically. */
export function Paint({ color, emissive = '#000000', roughness = 0.7, map }: { color: string; emissive?: string; roughness?: number; map?: Texture }) {
  return <meshStandardMaterial color={color} emissive={emissive} roughness={roughness} metalness={0} map={map ?? null} />
}

/** Thin anime-style ink outline for code-built meshes (Blender models carry their own). */
export function Ink({ thickness = 0.01 }: { thickness?: number }) {
  return <Outlines thickness={thickness} color={INK} />
}

import { Outlines } from '@react-three/drei'
import { DataTexture, NearestFilter, RedFormat } from 'three'

export const INK = '#3a2a4a'

/** Three hard light bands: the classic cel-shaded anime look. */
export const gradient = new DataTexture(new Uint8Array([150, 215, 255]), 3, 1, RedFormat)
gradient.minFilter = NearestFilter
gradient.magFilter = NearestFilter
gradient.needsUpdate = true

export function Toon({ color, emissive = '#000000' }: { color: string; emissive?: string }) {
  return <meshToonMaterial color={color} emissive={emissive} gradientMap={gradient} />
}

export function Ink({ thickness = 0.012 }: { thickness?: number }) {
  return <Outlines thickness={thickness} color={INK} />
}

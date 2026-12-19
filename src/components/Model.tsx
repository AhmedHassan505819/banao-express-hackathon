import { useGLTF } from '@react-three/drei'
import type { ThreeElements } from '@react-three/fiber'
import { useMemo } from 'react'
import { Color, FrontSide, Mesh, MeshBasicMaterial, MeshToonMaterial, type Material } from 'three'
import { gradient, INK } from './toon'

export const MODELS = [
  'diary',
  'keepsake_box',
  'time_capsule',
  'side_table',
  'bed',
  'sofa',
  'bookshelf',
  'plant',
  'floor_lamp',
  'attic_boxes',
] as const
export type ModelName = (typeof MODELS)[number]

const url = (name: ModelName) => `${import.meta.env.BASE_URL}models/${name}.glb`
MODELS.forEach((m) => useGLTF.preload(url(m)))

// The Blender shell has flipped normals, so with normal culling only its silhouette shows: the ink outline.
const inkMaterial = new MeshBasicMaterial({ color: INK, side: FrontSide })

// one toon material per colour, shared across every model
const toonCache = new Map<string, Material>()
function toon(color: Color, unlit = false) {
  const key = `${unlit ? 'u' : 't'}${color.getHexString()}`
  let m = toonCache.get(key)
  if (!m) {
    m = unlit ? new MeshBasicMaterial({ color }) : new MeshToonMaterial({ color, gradientMap: gradient })
    toonCache.set(key, m)
  }
  return m
}

type Props = ThreeElements['group'] & { name: ModelName; accent?: string }

/**
 * A Blender-made prop with its materials swapped for cel shading.
 * "Accent" / "AccentLight" materials take the room's colour when `accent` is given.
 */
export function Model({ name, accent, ...props }: Props) {
  const { scene } = useGLTF(url(name))

  const object = useMemo(() => {
    const root = scene.clone(true)
    const accentColor = accent ? new Color(accent) : null
    const accentLight = accentColor ? accentColor.clone().lerp(new Color('#ffffff'), 0.55) : null
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const src = o.material as MeshToonMaterial
      const n = src.name
      if (n.startsWith('Ink')) o.material = inkMaterial
      else if (n.startsWith('Glow')) o.material = toon(src.color, true)
      else if (n === 'AccentLight' && accentLight) o.material = toon(accentLight)
      else if (n === 'Accent' && accentColor) o.material = toon(accentColor)
      else o.material = toon(src.color)
    })
    return root
  }, [scene, accent])

  return (
    <group {...props}>
      <primitive object={object} />
    </group>
  )
}

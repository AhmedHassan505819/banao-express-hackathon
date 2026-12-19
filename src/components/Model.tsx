import { useGLTF } from '@react-three/drei'
import type { ThreeElements } from '@react-three/fiber'
import { useMemo } from 'react'
import { Color, FrontSide, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Group, type Material } from 'three'
import { INK } from './toon'

export const MODELS = [
  'diary',
  'keepsake_box',
  'heart_box',
  'shoebox',
  'biscuit_tin',
  'suitcase',
  'time_capsule',
  'photo_frame',
  'side_table',
  'bed',
  'sofa',
  'bookshelf',
  'plant',
  'plant_tall',
  'floor_lamp',
  'attic_boxes',
  'nightstand',
  'desk',
  'chair',
  'armchair',
  'coffee_table',
  'wardrobe',
  'dresser',
  'wall_frames',
  'wall_clock',
  'wall_shelf',
  'string_lights',
  'trunk',
  'rocking_chair',
  'floor_cushions',
  'books_stack',
  'globe',
  'desk_lamp',
] as const
export type ModelName = (typeof MODELS)[number]

const url = (name: ModelName) => `${import.meta.env.BASE_URL}models/${name}.glb`
MODELS.forEach((m) => useGLTF.preload(url(m)))

// The Blender shell has flipped normals, so with normal culling only its silhouette shows: the ink outline.
const inkMaterial = new MeshBasicMaterial({ color: INK, side: FrontSide })

/** How each Blender material name should feel under light. */
function surface(name: string) {
  if (/^(Gold|Steel|Metal|Brass|TinInside)/.test(name)) return { metalness: 0.75, roughness: 0.28 }
  if (/^(Hands|Cord|Cap)/.test(name)) return { metalness: 0.2, roughness: 0.5 }
  if (/^(Glass|Window)/.test(name)) return { metalness: 0, roughness: 0.08 }
  if (/^(Wood|Backing|Stand)/.test(name)) return { metalness: 0, roughness: 0.55 }
  if (/^(Paper|Pages|Envelope|Matboard|Lining|Cardboard|Tape|Kraft|Tissue|Ticket)/.test(name)) return { metalness: 0, roughness: 0.9 }
  if (/^(Book|Pot|Marble|Wax|Keyhole|Ocean|Frame|Leather)/.test(name)) return { metalness: 0, roughness: 0.45 }
  return { metalness: 0, roughness: 0.78 } // fabric, paint, plants
}

const cache = new Map<string, Material>()
function shared(name: string, color: Color, side: Material['side']) {
  const key = `${name}|${color.getHexString()}|${side}`
  let m = cache.get(key)
  if (!m) {
    if (name.startsWith('Glow')) {
      m = new MeshBasicMaterial({ color: color.clone().multiplyScalar(4), toneMapped: false })
    } else {
      m = new MeshStandardMaterial({ color, side, ...surface(name), envMapIntensity: 0.9 })
    }
    cache.set(key, m)
  }
  return m
}

/**
 * Clone of a Blender model with physically-based materials. "Accent" / "AccentLight" take `accent`
 * (a room or memory colour). "Photo" gets its own material so each frame can show a different picture.
 */
export function useModel(name: ModelName, accent?: string): Group {
  const { scene } = useGLTF(url(name))
  return useMemo(() => {
    const root = scene.clone(true)
    const accentColor = accent ? new Color(accent) : null
    const accentLight = accentColor ? accentColor.clone().lerp(new Color('#ffffff'), 0.5) : null
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const src = o.material as MeshStandardMaterial
      const n = src.name
      if (n.startsWith('Ink')) {
        o.material = inkMaterial
        o.castShadow = false
        o.receiveShadow = false
        o.raycast = () => {} // outlines should not catch clicks
        return
      }
      // thin cords and lit bulbs throw speckled, distracting shadows across the walls
      o.castShadow = !(n.startsWith('Cord') || n.startsWith('Glow'))
      o.receiveShadow = true
      if (n.startsWith('Photo')) o.material = new MeshStandardMaterial({ color: src.color, roughness: 0.4, metalness: 0 })
      else if (n === 'AccentLight' && accentLight) o.material = shared(n, accentLight, src.side)
      else if (n === 'Accent' && accentColor) o.material = shared(n, accentColor, src.side)
      else o.material = shared(n, src.color, src.side)
    })
    return root
  }, [scene, accent])
}

type Props = ThreeElements['group'] & { name: ModelName; accent?: string }

export function Model({ name, accent, ...props }: Props) {
  const object = useModel(name, accent)
  return (
    <group {...props}>
      <primitive object={object} />
    </group>
  )
}

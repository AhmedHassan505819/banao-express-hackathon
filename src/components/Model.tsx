import { useGLTF } from '@react-three/drei'
import { useFrame, type ThreeElements } from '@react-three/fiber'
import { useMemo } from 'react'
import { BufferAttribute, BufferGeometry, Color, FrontSide, Matrix4, type InterleavedBufferAttribute, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Group, type Material, type Object3D } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { uniforms } from '../ambient'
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
  'memory_jar',
  'mochi',
  'dango',
  'miso',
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
  'songbird',
  'pendant_lamp',
  'hanging_plant',
  'corkboard',
  'mirror',
  'bunting',
  'tea_set',
  'vase_flowers',
  'candles',
  'radio',
  'cactus',
  'teddy',
  'slippers',
  'lantern',
  'stack_crates',
  'fireplace',
  'bench',
  'record_player',
  'easel',
  'coat_rack',
  'blanket_ladder',
  'bean_bag',
  'pouf',
  'mochi_bed',
  'guitar',
  'rug_round',
  'rug_rect',
] as const
export type ModelName = (typeof MODELS)[number]

const url = (name: ModelName) => `${import.meta.env.BASE_URL}models/${name}.glb`

const asked = new Set<ModelName>()
/** Start fetching and parsing a model before anything needs it (once). */
export function preloadModel(name: ModelName) {
  if (asked.has(name)) return
  asked.add(name)
  useGLTF.preload(url(name))
}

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
    } else if (name.startsWith('Glass')) {
      // see-through jars: faint tint, bright highlights, no depth writes so what's inside shows
      m = new MeshStandardMaterial({ color, side, transparent: true, opacity: 0.28, roughness: 0.05, metalness: 0.1, depthWrite: false, envMapIntensity: 1.6 })
    } else {
      m = new MeshStandardMaterial({ color, side, ...surface(name), envMapIntensity: 0.9 })
    }
    cache.set(key, m)
  }
  return m
}

// Plants sway in the air from the window. Each material gets a twin whose vertices lean with height
// (the outline shell too, so the ink stays on its leaf).
const SWAYS: readonly string[] = ['plant', 'plant_tall']
const swayCache = new Map<Material, Material>()
function swaying(m: Material) {
  let s = swayCache.get(m)
  if (!s) {
    s = m.clone()
    s.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime
      shader.uniforms.uBreeze = uniforms.uBreeze
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uBreeze;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float lean = transformed.y * transformed.y * (0.012 + 0.03 * uBreeze);
          transformed.x += sin(uTime * 1.3 + transformed.y * 2.0) * lean;
          transformed.z += sin(uTime * 1.7 + transformed.x * 3.0 + 1.0) * lean * 0.6;`,
        )
    }
    s.customProgramCacheKey = () => 'sway'
    swayCache.set(m, s)
  }
  return s
}

/** A plain float copy of an attribute: compressed models store some as small integers, which can't merge with floats. */
function toFloat(a: BufferAttribute | InterleavedBufferAttribute) {
  const out = new Float32Array(a.count * a.itemSize)
  for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k)
  return new BufferAttribute(out, a.itemSize)
}

// Parts the code moves or swaps keep their own meshes; everything else in a model is merged.
const KEEP = /_pivot$|^padlock$|^photo$/
// Mochi is animated part by part, so it is left exactly as modelled.
const UNMERGED: readonly string[] = ['mochi']

/**
 * Merge a model's static meshes into one per material, so a bookshelf of forty books costs a handful
 * of draw calls instead of eighty (each part also has an ink-outline twin). Parts under a node the
 * code moves stay separate, and so does anything mirrored (merging would flip its faces inside out).
 */
function mergeStatic(root: Object3D) {
  root.updateMatrixWorld(true)
  // the model itself, then each moving part (a drawer, a door, a lid), merged on its own
  const owners: Object3D[] = [root]
  root.traverse((o) => o !== root && /_pivot$/.test(o.name) && owners.push(o))
  for (const owner of owners) mergeUnder(owner)
}

function mergeUnder(owner: Object3D) {
  const inv = new Matrix4().copy(owner.matrixWorld).invert()
  const groups = new Map<string, { material: Material; cast: boolean; ink: boolean; meshes: Mesh[] }>()
  owner.traverse((o) => {
    if (!(o instanceof Mesh) || Array.isArray(o.material) || o.userData.photo) return
    // a part of some other moving piece (or one the code swaps) is not this owner's to merge
    for (let p: Object3D | null = o; p && p !== owner; p = p.parent) if (KEEP.test(p.name)) return
    if (o.matrixWorld.determinant() < 0) return
    const key = `${o.material.uuid}|${o.castShadow}`
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { material: o.material, cast: o.castShadow, ink: o.material === inkMaterial, meshes: [] }))
    g.meshes.push(o)
  })
  const m = new Matrix4()
  for (const g of groups.values()) {
    if (g.meshes.length < 2) continue
    // every piece must carry the same attributes, as floats, all indexed or none
    const names = Object.keys(g.meshes[0].geometry.attributes).filter((a) => g.meshes.every((mesh) => a in mesh.geometry.attributes))
    let geos = g.meshes.map((mesh) => {
      const geo = new BufferGeometry()
      for (const a of names) geo.setAttribute(a, toFloat(mesh.geometry.getAttribute(a)))
      if (mesh.geometry.index) geo.setIndex(mesh.geometry.index.clone())
      return geo.applyMatrix4(m.multiplyMatrices(inv, mesh.matrixWorld))
    })
    if (geos.some((geo) => geo.index) && geos.some((geo) => !geo.index)) geos = geos.map((geo) => (geo.index ? geo.toNonIndexed() : geo))
    const merged = mergeGeometries(geos)
    geos.forEach((geo) => geo.dispose())
    if (!merged) continue
    const mesh = new Mesh(merged, g.material)
    mesh.castShadow = g.cast
    mesh.receiveShadow = !g.ink
    if (g.ink) mesh.raycast = () => {}
    owner.add(mesh)
    for (const old of g.meshes) old.parent?.remove(old)
  }
}

const prepared = new Map<string, Group>()

/** The model with this accent, materials assigned and static parts merged; made once, then cloned. */
function prepare(scene: Group, name: ModelName, accent?: string) {
  const key = `${name}|${accent ?? ''}`
  const hit = prepared.get(key)
  if (hit) return hit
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
    o.castShadow = !(n.startsWith('Cord') || n.startsWith('Glow') || n.startsWith('Glass'))
    o.receiveShadow = true
    if (n.startsWith('Photo')) {
      o.userData.photo = src.color.getHex() // each copy gets its own material (see useModel)
      o.material = new MeshStandardMaterial({ color: src.color, roughness: 0.4, metalness: 0 })
    } else if (n === 'AccentLight' && accentLight) o.material = shared(n, accentLight, src.side)
    else if (n === 'Accent' && accentColor) o.material = shared(n, accentColor, src.side)
    else o.material = shared(n, src.color, src.side)
  })
  if (SWAYS.includes(name)) root.traverse((o) => o instanceof Mesh && !o.userData.photo && (o.material = swaying(o.material as Material)))
  if (!UNMERGED.includes(name)) mergeStatic(root)
  prepared.set(key, root)
  return root
}

/**
 * Copy of a Blender model with physically-based materials. "Accent" / "AccentLight" take `accent`
 * (a room or memory colour). "Photo" gets its own material so each frame can show a different picture.
 * Copies share geometry and materials, so a room full of them stays light.
 */
export function useModel(name: ModelName, accent?: string): Group {
  const { scene } = useGLTF(url(name))
  return useMemo(() => {
    const root = prepare(scene, name, accent).clone(true)
    root.traverse((o) => {
      if (o instanceof Mesh && o.userData.photo !== undefined) o.material = new MeshStandardMaterial({ color: o.userData.photo, roughness: 0.4, metalness: 0 })
    })
    return root
  }, [scene, accent, name])
}

/** The wall clock keeps real time, second hand ticking. */
function Clock({ object }: { object: Object3D }) {
  const hands = useMemo(
    () => ({ h: object.getObjectByName('hour_pivot'), m: object.getObjectByName('minute_pivot'), s: object.getObjectByName('second_pivot') }),
    [object],
  )
  useFrame(() => {
    const d = new Date()
    const ms = d.getMilliseconds() / 1000
    const tick = d.getSeconds() + Math.min(1, ms * 6) ** 0.5 // snaps over in the first moment of each second
    const min = d.getMinutes() + d.getSeconds() / 60
    const hour = (d.getHours() % 12) + min / 60
    if (hands.s) hands.s.rotation.z = (-tick / 60) * Math.PI * 2
    if (hands.m) hands.m.rotation.z = (-min / 60) * Math.PI * 2
    if (hands.h) hands.h.rotation.z = (-hour / 12) * Math.PI * 2
  })
  return null
}

type Props = ThreeElements['group'] & { name: ModelName; accent?: string }

export function Model({ name, accent, ...props }: Props) {
  const object = useModel(name, accent)
  return (
    <group {...props}>
      <primitive object={object} />
      {name === 'wall_clock' && <Clock object={object} />}
    </group>
  )
}

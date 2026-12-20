import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Box3, CanvasTexture, Color, MathUtils, Matrix4, Mesh, Vector3, SRGBColorSpace, TextureLoader, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import { isLocked, isSealed, isVaulted, modelOf, type Memory } from '../memories'
import { usePhotoUrl } from '../photos'
import { useNow } from '../useNow'
import { useModel } from './Model'

const PHOTO_ASPECT = 0.23 / 0.31 // the photo opening in photo_frame.glb

/** Crop a texture to fill the frame opening, like CSS object-fit: cover. */
function cover(tex: Texture, aspect: number) {
  const img = tex.image as { width: number; height: number }
  const a = img.width / img.height
  if (a > aspect) {
    tex.repeat.set(aspect / a, 1)
    tex.offset.set((1 - aspect / a) / 2, 0)
  } else {
    tex.repeat.set(1, a / aspect)
    tex.offset.set(0, (1 - a / aspect) / 2)
  }
}

let emptyPhoto: CanvasTexture | null = null
function placeholder() {
  if (emptyPhoto) return emptyPhoto
  const c = document.createElement('canvas')
  c.width = 230
  c.height = 310
  const g = c.getContext('2d')!
  g.fillStyle = '#efe9f7'
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = '#b8aed0'
  g.font = '600 26px Nunito, system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText('add a photo', c.width / 2, c.height / 2 + 8)
  emptyPhoto = new CanvasTexture(c)
  emptyPhoto.colorSpace = SRGBColorSpace
  emptyPhoto.flipY = false
  return emptyPhoto
}

/** A memory's 3D object. `open` swings lids and covers open (a locked capsule stays shut). */
export function ItemModel({ memory, open = false }: { memory: Memory; open?: boolean }) {
  const root = useModel(modelOf(memory), memory.color)
  const sealed = isSealed(memory)
  const now = useNow(1000, sealed)
  const locked = isLocked(memory, now)
  const vaulted = isVaulted(memory)
  // the front of the object, where a padlock or wax seal hangs
  const front = useMemo(() => {
    // measured relative to the model itself, wherever it stands in the house
    const b = new Box3()
    const m = new Matrix4()
    root.traverse((o) => o.updateMatrix())
    root.traverse((o) => {
      const g = (o as Mesh).geometry
      if (!(o as Mesh).isMesh || !g) return
      if (!g.boundingBox) g.computeBoundingBox()
      m.copy(o.matrix)
      for (let p = o.parent; p && p !== root; p = p.parent) m.premultiply(p.matrix)
      if (o !== root) b.union(g.boundingBox!.clone().applyMatrix4(m))
    })
    if (b.isEmpty()) return { at: new Vector3(0, 0.1, 0.1), size: 1 }
    const w = Math.min(b.max.x - b.min.x, (b.max.y - b.min.y) * 1.6)
    return { at: new Vector3((b.min.x + b.max.x) / 2, b.min.y + (b.max.y - b.min.y) * 0.5, b.max.z + 0.006), size: MathUtils.clamp(w / 0.22, 1.2, 3) }
  }, [root])

  const parts = useMemo(() => {
    const find = (n: string) => root.getObjectByName(n) as Object3D | undefined
    // only a photo frame's picture is swapped; boxes carry little decorative polaroids of their own
    const photo = memory.kind === 'frame' ? find('photo') : undefined
    return { lid: find('lid_pivot'), cover: find('cover_pivot'), padlock: find('padlock'), photo: photo instanceof Mesh ? photo : undefined }
  }, [root, memory.kind])

  // photo frames show their picture
  const photoId = memory.kind === 'frame' ? memory.things.find((t) => t.photo)?.photo : undefined
  const url = usePhotoUrl(photoId)
  useEffect(() => {
    const mesh = parts.photo
    if (!mesh) return
    const mat = mesh.material as MeshStandardMaterial
    mat.color.set('#ffffff')
    if (!url) {
      mat.map = placeholder()
      mat.needsUpdate = true
      return
    }
    let gone = false
    let loaded: Texture | null = null
    new TextureLoader().load(url, (tex) => {
      if (gone) return tex.dispose()
      tex.colorSpace = SRGBColorSpace
      tex.flipY = false // glTF UV convention
      cover(tex, PHOTO_ASPECT)
      loaded = tex
      mat.map = tex
      mat.needsUpdate = true
    })
    return () => {
      gone = true
      loaded?.dispose()
    }
  }, [url, parts.photo])

  useFrame((_, dt) => {
    const canOpen = open && !(memory.kind === 'capsule' && locked) && !vaulted
    if (parts.lid) parts.lid.rotation.x = MathUtils.damp(parts.lid.rotation.x, canOpen ? -1.95 : 0, 5, dt)
    if (parts.cover) parts.cover.rotation.z = MathUtils.damp(parts.cover.rotation.z, canOpen ? 2.95 : 0, 5, dt)
    if (parts.padlock) {
      parts.padlock.visible = sealed && locked
      // a locked capsule rattles its padlock when you try to open it
      parts.padlock.rotation.z = open && locked ? Math.sin(performance.now() / 45) * 0.12 : 0
    }
  })

  return (
    <>
      <primitive object={root} />
      {vaulted && <Padlock at={front.at} size={front.size} shake={open} />}
      {memory.vault?.kind === 'burn' && <WaxSeal at={front.at} size={front.size} />}
      {memory.kind === 'jar' && <Fireflies count={memory.things.filter((t) => t.audio).length} color={memory.color} />}
    </>
  )
}

/** One glowing firefly in the jar for every voice note kept in it. */
function Fireflies({ count, color }: { count: number; color: string }) {
  const flies = useRef<(Mesh | null)[]>([])
  const seeds = useMemo(() => Array.from({ length: Math.min(count, 16) }, (_, i) => ({ a: i * 2.39, s: 0.6 + ((i * 37) % 10) / 12, h: 0.06 + ((i * 53) % 10) / 55 })), [count])
  const glow = useMemo(() => new Color(color).lerp(new Color('#fff2a8'), 0.6).multiplyScalar(5), [color])
  useFrame(({ clock }) => {
    const t = clock.elapsedTime
    seeds.forEach((sd, i) => {
      const m = flies.current[i]
      if (!m) return
      const a = sd.a + t * 0.6 * sd.s
      m.position.set(Math.cos(a) * 0.05, sd.h + Math.sin(t * 1.3 * sd.s + sd.a) * 0.02, Math.sin(a) * 0.05)
      m.scale.setScalar(0.7 + 0.3 * Math.sin(t * 3 * sd.s + i))
    })
  })
  return (
    <>
      {seeds.map((_, i) => (
        <mesh key={i} ref={(m) => void (flies.current[i] = m)}>
          <sphereGeometry args={[0.009, 8, 6]} />
          <meshBasicMaterial color={glow} toneMapped={false} />
        </mesh>
      ))}
    </>
  )
}

/** A little brass padlock on a memory locked with friends or a riddle. */
function Padlock({ at, size, shake }: { at: Vector3; size: number; shake: boolean }) {
  const ref = useRef<Object3D>(null)
  useFrame(() => {
    if (ref.current) ref.current.rotation.z = shake ? Math.sin(performance.now() / 45) * 0.15 : 0
  })
  return (
    <group position={at} scale={size}>
      <group ref={ref}>
        <mesh position={[0, 0.026, 0.004]} castShadow>
          <torusGeometry args={[0.014, 0.0035, 8, 20, Math.PI]} />
          <meshStandardMaterial color="#c9ced6" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.006, 0.006]} castShadow>
          <boxGeometry args={[0.04, 0.034, 0.014]} />
          <meshStandardMaterial color="#d9a441" metalness={0.75} roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.006, 0.0135]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.0045, 0.0045, 0.002, 12]} />
          <meshStandardMaterial color="#3a2a4a" roughness={0.6} />
        </mesh>
      </group>
    </group>
  )
}

/** A red wax seal: this one burns after reading. */
function WaxSeal({ at, size }: { at: Vector3; size: number }) {
  return (
    <mesh position={at} scale={size} rotation={[Math.PI / 2, 0, 0]} castShadow>
      <cylinderGeometry args={[0.022, 0.024, 0.008, 18]} />
      <meshStandardMaterial color="#b3322a" roughness={0.45} emissive="#5a0e08" emissiveIntensity={0.3} />
    </mesh>
  )
}

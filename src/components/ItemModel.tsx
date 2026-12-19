import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { CanvasTexture, Color, MathUtils, Mesh, SRGBColorSpace, TextureLoader, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import { isLocked, isSealed, modelOf, type Memory } from '../memories'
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
    const canOpen = open && !(memory.kind === 'capsule' && locked)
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

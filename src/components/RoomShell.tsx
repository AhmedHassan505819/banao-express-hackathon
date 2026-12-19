import { useMemo } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Vector3 } from 'three'
import type { RoomLayout } from '../house'
import { ROOM_HALF, ROOM_HEIGHT, WALLS, WIN_X, type Wall } from '../rooms'
import { curtainTexture, floorTexture, panelTexture, rugTexture, skyTexture, sunPatchTexture, wallpaperTexture } from '../textures'
import { Ink, Paint } from './toon'

const SIZE = ROOM_HALF * 2
const PANEL_H = 1.0 // wainscoting height
const TRIM = '#fffaf5'

/** Window opening, in the wall's local space (x across, y up, +z into the room). */
export const WIN = { w: 1.7, h: 1.2, y: 1.85 }
/** Direction sunlight travels through the window, in the window wall's local space. */
export const SUN_LOCAL = new Vector3(0.28, -0.62, 1).normalize()

interface ShellLook {
  wall: string
  floor: string
  ceiling: string
  accent: string
  wallpaper: RoomLayout['room']['wallpaper']
}

/** Floor, ceiling, papered and panelled walls, a rug, and a sunny window. */
export function RoomShell({ layout }: { layout: RoomLayout }) {
  const def = { ...layout.palette, wallpaper: layout.room.wallpaper, window: layout.window, beams: layout.beams }
  const floor = useMemo(() => {
    const t = floorTexture(def.floor).clone()
    t.repeat.set(SIZE / 2, SIZE / 2)
    t.needsUpdate = true
    return t
  }, [def.floor])

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[SIZE, SIZE]} />
        <meshStandardMaterial map={floor} roughness={0.5} metalness={0} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, ROOM_HEIGHT, 0]}>
        <planeGeometry args={[SIZE, SIZE]} />
        <Paint color={def.ceiling} roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} receiveShadow>
        <circleGeometry args={[1.8, 64]} />
        <meshStandardMaterial map={rugTexture(def.accent)} roughness={1} />
      </mesh>

      {(Object.keys(WALLS) as Wall[]).map((w) => (
        <WallPanel key={w} wall={w} def={def} />
      ))}
      <Window wall={def.window} accent={def.accent} />
      {def.beams && <Beams />}
    </group>
  )
}

function WallPanel({ wall, def }: { wall: Wall; def: ShellLook }) {
  const { pos, rot } = WALLS[wall]
  const paper = useMemo(() => {
    const t = wallpaperTexture(def.wall, def.accent, def.wallpaper).clone()
    t.repeat.set(SIZE, ROOM_HEIGHT - PANEL_H)
    t.needsUpdate = true
    return t
  }, [def.wall, def.accent, def.wallpaper])
  const panel = useMemo(() => {
    const t = panelTexture('#fbf4ec').clone()
    t.repeat.set(SIZE, 1)
    t.needsUpdate = true
    return t
  }, [])

  return (
    <group position={pos} rotation={[0, rot, 0]}>
      <mesh position={[0, PANEL_H + (ROOM_HEIGHT - PANEL_H) / 2, 0]} receiveShadow>
        <planeGeometry args={[SIZE, ROOM_HEIGHT - PANEL_H]} />
        <meshStandardMaterial map={paper} roughness={0.85} />
      </mesh>
      <mesh position={[0, PANEL_H / 2, 0.012]} receiveShadow>
        <planeGeometry args={[SIZE, PANEL_H]} />
        <meshStandardMaterial map={panel} roughness={0.6} />
      </mesh>
      {/* chair rail, skirting board, crown moulding */}
      <mesh position={[0, PANEL_H, 0.025]} receiveShadow>
        <boxGeometry args={[SIZE, 0.05, 0.05]} />
        <Paint color={TRIM} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.08, 0.025]} receiveShadow>
        <boxGeometry args={[SIZE, 0.16, 0.05]} />
        <Paint color={TRIM} roughness={0.5} />
      </mesh>
      <mesh position={[0, ROOM_HEIGHT - 0.05, 0.04]}>
        <boxGeometry args={[SIZE, 0.1, 0.08]} />
        <Paint color={TRIM} roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.75, 0.008]}>
        <boxGeometry args={[SIZE, 0.035, 0.016]} />
        <Paint color={def.accent} roughness={0.5} />
      </mesh>
    </group>
  )
}

function Window({ wall, accent }: { wall: Wall; accent: string }) {
  const { pos, rot } = WALLS[wall]
  const { w, h, y } = WIN

  // light shaft from the window to the floor, fading out as it goes
  const shaft = useMemo(() => {
    const top = [
      [-w / 2, y + h / 2],
      [w / 2, y + h / 2],
      [w / 2, y - h / 2],
      [-w / 2, y - h / 2],
    ]
    const near = top.map(([x, yy]) => [x, yy, 0.06])
    const far = top.map(([x, yy]) => {
      const s = yy / -SUN_LOCAL.y
      return [x + SUN_LOCAL.x * s, 0.02, SUN_LOCAL.z * s]
    })
    const v = [...near, ...far].flat()
    const c = [...near.map(() => [1, 0.9, 0.7]), ...far.map(() => [0, 0, 0])].flat().map((n) => n * 0.09)
    const idx = [0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(v), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3))
    g.setIndex(idx)
    return { geometry: g, floor: far }
  }, [w, h, y])

  // sunlit patch where the shaft meets the floor
  const patch = useMemo(() => {
    const [a, b, c, d] = shaft.floor
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array([...d, ...c, ...b, ...a].map((n, i) => (i % 3 === 1 ? 0.012 : n))), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
    g.setIndex([0, 1, 2, 0, 2, 3])
    return g
  }, [shaft])

  return (
    <group position={pos} rotation={[0, rot, 0]}>
     <group position={[WIN_X, 0, 0]}>
      <group position={[0, y, 0.03]}>
        <mesh>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial map={skyTexture()} toneMapped={false} color={[1.25, 1.25, 1.25]} />
        </mesh>
        {[
          [0, h / 2, w + 0.12, 0.09],
          [0, -h / 2, w + 0.12, 0.09],
          [-w / 2, 0, 0.09, h],
          [w / 2, 0, 0.09, h],
          [0, 0, 0.05, h],
          [0, 0, w, 0.05],
        ].map(([x, yy, bw, bh], i) => (
          <mesh key={i} position={[x, yy, 0.035]} castShadow>
            <boxGeometry args={[bw, bh, 0.07]} />
            <Paint color={TRIM} roughness={0.45} />
            <Ink thickness={0.006} />
          </mesh>
        ))}
        <mesh position={[0, -h / 2 - 0.09, 0.09]} castShadow receiveShadow>
          <boxGeometry args={[w + 0.34, 0.06, 0.2]} />
          <Paint color={TRIM} roughness={0.45} />
          <Ink thickness={0.006} />
        </mesh>
        {/* curtains and rod */}
        <mesh position={[0, h / 2 + 0.22, 0.16]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.018, 0.018, w + 1.3, 12]} />
          <meshStandardMaterial color="#c9a27e" metalness={0.6} roughness={0.35} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * (w / 2 + 0.32), -0.2, 0.14]} castShadow receiveShadow>
            <boxGeometry args={[0.42, h + 0.85, 0.05]} />
            <meshStandardMaterial map={curtainTexture(accent)} roughness={0.95} />
          </mesh>
        ))}
      </group>

      <mesh geometry={shaft.geometry}>
        <meshBasicMaterial vertexColors transparent blending={AdditiveBlending} depthWrite={false} side={DoubleSide} toneMapped={false} />
      </mesh>
      <mesh geometry={patch}>
        <meshBasicMaterial map={sunPatchTexture()} color="#ffe2b0" transparent opacity={0.35} blending={AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
     </group>
    </group>
  )
}

function Beams() {
  return (
    <group>
      {[-2.4, 0, 2.4].map((z) => (
        <mesh key={z} position={[0, ROOM_HEIGHT - 0.16, z]} castShadow>
          <boxGeometry args={[SIZE, 0.22, 0.24]} />
          <Paint color="#a67650" roughness={0.6} />
          <Ink thickness={0.012} />
        </mesh>
      ))}
    </group>
  )
}

import { ROOM_HALF, ROOM_HEIGHT, WALLS, type RoomDef, type Wall } from '../rooms'
import { Ink, Toon } from './toon'

const SIZE = ROOM_HALF * 2

/** Floor, ceiling, four walls, skirting, a rug and a window. */
export function RoomShell({ def }: { def: RoomDef }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SIZE, SIZE]} />
        <Toon color={def.floor} />
      </mesh>
      <FloorBoards />
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, ROOM_HEIGHT, 0]}>
        <planeGeometry args={[SIZE, SIZE]} />
        <Toon color={def.ceiling} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]}>
        <circleGeometry args={[1.7, 48]} />
        <Toon color={def.accent} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
        <ringGeometry args={[1.45, 1.55, 48]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>

      {(Object.keys(WALLS) as Wall[]).map((w) => (
        <WallPanel key={w} wall={w} def={def} />
      ))}
      <Window wall={def.window} />
    </group>
  )
}

function WallPanel({ wall, def }: { wall: Wall; def: RoomDef }) {
  const { pos, rot } = WALLS[wall]
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      <mesh position={[0, ROOM_HEIGHT / 2, 0]}>
        <planeGeometry args={[SIZE, ROOM_HEIGHT]} />
        <Toon color={def.wall} />
      </mesh>
      {/* skirting board and picture rail */}
      <mesh position={[0, 0.09, 0.02]}>
        <boxGeometry args={[SIZE, 0.18, 0.04]} />
        <Toon color="#ffffff" />
      </mesh>
      <mesh position={[0, 2.75, 0.015]}>
        <boxGeometry args={[SIZE, 0.05, 0.03]} />
        <Toon color={def.accent} />
      </mesh>
    </group>
  )
}

function FloorBoards() {
  const lines = []
  for (let i = -ROOM_HALF + 0.5; i < ROOM_HALF; i += 0.5) {
    lines.push(
      <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[i, 0.003, 0]}>
        <planeGeometry args={[0.015, SIZE]} />
        <meshBasicMaterial color="#3a2a4a" transparent opacity={0.18} />
      </mesh>,
    )
  }
  return <group>{lines}</group>
}

function Window({ wall }: { wall: Wall }) {
  const { pos, rot } = WALLS[wall]
  const w = 1.7
  const h = 1.2
  return (
    <group position={pos} rotation={[0, rot, 0]}>
      <group position={[0, 1.85, 0.03]}>
        <mesh>
          <planeGeometry args={[w, h]} />
          <meshBasicMaterial color="#bfe6ff" />
        </mesh>
        {/* a couple of anime clouds */}
        <mesh position={[-0.35, 0.18, 0.005]}>
          <circleGeometry args={[0.16, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[-0.18, 0.2, 0.005]}>
          <circleGeometry args={[0.2, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh position={[0.4, -0.2, 0.005]}>
          <circleGeometry args={[0.13, 24]} />
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        {[
          [0, h / 2, w + 0.1, 0.08],
          [0, -h / 2, w + 0.1, 0.08],
          [-w / 2, 0, 0.08, h],
          [w / 2, 0, 0.08, h],
          [0, 0, 0.05, h],
          [0, 0, w, 0.05],
        ].map(([x, y, bw, bh], i) => (
          <mesh key={i} position={[x, y, 0.03]}>
            <boxGeometry args={[bw, bh, 0.06]} />
            <Toon color="#ffffff" />
            <Ink thickness={0.008} />
          </mesh>
        ))}
        <mesh position={[0, -h / 2 - 0.08, 0.08]}>
          <boxGeometry args={[w + 0.3, 0.06, 0.18]} />
          <Toon color="#ffffff" />
          <Ink thickness={0.008} />
        </mesh>
      </group>
    </group>
  )
}

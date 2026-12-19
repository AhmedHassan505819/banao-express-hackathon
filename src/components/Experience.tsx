import { Environment, Lightformer } from '@react-three/drei'
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { Suspense, useMemo } from 'react'
import { Vector3 } from 'three'
import { ROOMS, WALLS } from '../rooms'
import { useStore } from '../store'
import { CameraRig } from './CameraRig'
import { Door } from './Door'
import { Item } from './Item'
import { Model } from './Model'
import { RoomShell, SUN_LOCAL } from './RoomShell'
import { Slot } from './Slot'

const UP = new Vector3(0, 1, 0)

export function Experience() {
  const room = useStore((s) => s.room)
  const memories = useStore((s) => s.memories)
  const def = ROOMS[room]

  // the sun comes in through this room's window
  const sunPos = useMemo(
    () => SUN_LOCAL.clone().applyAxisAngle(UP, WALLS[def.window].rot).multiplyScalar(-9).toArray(),
    [def.window],
  )

  return (
    <>
      <color attach="background" args={[def.ceiling]} />
      <ambientLight intensity={0.2} />
      <hemisphereLight args={['#fff8f0', def.floor, 0.5]} />
      <directionalLight
        position={sunPos}
        intensity={2.4}
        color="#ffe4bd"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={6}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-camera-near={1}
        shadow-camera-far={20}
      />
      {def.decor
        .filter((d) => d.model === 'floor_lamp')
        .map((d, i) => (
          <pointLight key={`${room}-lamp-${i}`} position={[d.pos[0], 1.42, d.pos[2]]} color="#ffc98a" intensity={2.4} distance={5} decay={2} />
        ))}

      {/* soft studio reflections for the gold, glass and glossy paint */}
      <Environment key={room} resolution={128} frames={1}>
        <Lightformer form="rect" intensity={1.3} color="#fff4e6" position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="rect" intensity={0.7} color={def.wall} position={[0, 1.8, -6]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.7} color={def.wall} position={[0, 1.8, 6]} rotation-y={Math.PI} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#ffe6bf" position={[6, 1.8, 0]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#ffe6bf" position={[-6, 1.8, 0]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
      </Environment>

      <Suspense fallback={null}>
        <CameraRig />
        <RoomShell def={def} />

        {def.decor.map((d, i) => (
          <Model key={`${room}-decor-${i}`} name={d.model} accent={def.accent} position={d.pos} rotation={[0, d.rot ?? 0, 0]} />
        ))}
        {def.doors.map((d) => (
          <Door key={`${room}-${d.to}`} door={d} color={def.accent} />
        ))}
        {def.slots.map((slot, i) => (
          <Slot key={`${room}-${i}`} room={room} index={i} slot={slot} color={def.accent} />
        ))}
        {Object.values(memories)
          .filter((m) => m.room === room && def.slots[m.slot])
          .map((m) => (
            <Item key={`${room}-${m.id}`} memory={m} slot={def.slots[m.slot]} />
          ))}
      </Suspense>

      <EffectComposer multisampling={4}>
        <N8AO halfRes aoRadius={0.45} distanceFalloff={0.6} intensity={2.4} color="#2a1a30" />
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.25} intensity={0.5} />
        <Vignette offset={0.3} darkness={0.4} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </>
  )
}

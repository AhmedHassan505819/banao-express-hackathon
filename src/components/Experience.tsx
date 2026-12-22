import { Environment, Lightformer } from '@react-three/drei'
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import { AmbientLight, Color, DirectionalLight, HemisphereLight, MathUtils, PointLight, Vector3, type PerspectiveCamera } from 'three'
import { ambient } from '../ambient'
import { useQuality } from '../quality'
import { sky } from '../sky'
import { WALLS } from '../rooms'
import { useLayout, useStore } from '../store'
import { CameraRig } from './CameraRig'
import { Door } from './Door'
import { Item } from './Item'
import { Ball } from './Ball'
import { Pet } from './Pet'
import { usePet } from '../pet'
import { isSolid } from '../petWorld'
import { Decor, LIGHT_ONLY } from './Furniture'
import { useHome } from '../home'
import { homeFx } from '../homeFx'
import { moodFx, tickMood } from '../moodFx'
import { RoomShell, SUN_LOCAL } from './RoomShell'
import { Slot } from './Slot'
import { AmbientDriver } from './WindowLife'
import { Soundscape } from '../sound/Soundscape'

const UP = new Vector3(0, 1, 0)

/** Decor that gives off light: height of the bulb, how far out from the wall, and the light itself. */
// warm lights hidden in the furniture, best first: only the first three in a room get a real light
const LAMPS = {
  fireplace: { y: 0.42, out: 0.5, color: '#ff9445', intensity: 2.6, distance: 4.5, flicker: 1 },
  pendant_lamp: { y: -1.0, out: 0, color: '#ffd6a0', intensity: 2.6, distance: 6, flicker: 0 },
  floor_lamp: { y: 1.42, out: 0, color: '#ffc98a', intensity: 2.4, distance: 5, flicker: 0 },
  string_lights: { y: -0.3, out: 0.35, color: '#ffd9a0', intensity: 1.4, distance: 4.5, flicker: 0 },
  lantern: { y: 0.25, out: 0, color: '#ffb35c', intensity: 0.7, distance: 2.2, flicker: 0.6 },
  candles: { y: 0.2, out: 0, color: '#ffb35c', intensity: 0.6, distance: 2, flicker: 0.6 },
  desk_lamp: { y: 0.3, out: 0, color: '#ffc98a', intensity: 0.7, distance: 2.2, flicker: 0 },
}
const LAMP_ORDER = Object.keys(LAMPS)

/** Lamps matter more as the light outside fades. */
const lampBoost = () => 1 + 1.1 * sky.night + 0.35 * sky.golden + 0.45 * sky.overcast * sky.day

const SUN_DAY = new Color('#ffe4bd')
const SUN_GOLD = new Color('#ffb27a')
const MOON = new Color('#8fa6ff')
const SKY_DAY = new Color('#fff8f0')
const SKY_NIGHT = new Color('#7f8fcf')
const moodTint = new Color('#fff8f0') // eases from one mood's colour to the next
const moodWant = new Color()
const CEILING = new Color('#ffcf99')

/** A point light; fire and candle flames flicker a little. */
function Lamp({ pos, color, intensity, distance, flicker, switchKey }: { pos: [number, number, number]; color: string; intensity: number; distance: number; flicker: number; switchKey: string }) {
  const ref = useRef<PointLight>(null)
  const on = useHome((s) => s.lights[switchKey] !== false)
  const level = useRef(on ? 1 : 0)
  useFrame(({ clock }, dt) => {
    if (!ref.current) return
    const t = clock.elapsedTime
    level.current = MathUtils.damp(level.current, on ? 1 : 0, 9, dt)
    const wobble = flicker ? 1 + flicker * (Math.sin(t * 7.3) * 0.06 + Math.sin(t * 13.1 + 1.7) * 0.05 + Math.sin(t * 23.7) * 0.03) : 1
    ref.current.intensity = intensity * wobble * lampBoost() * level.current
  })
  return <pointLight ref={ref} position={pos} color={color} intensity={intensity} distance={distance} decay={2} />
}

/** `live` is false while the landing page is up: the room is only a backdrop then. */
/**
 * The view keeps about the same width on any screen: held upright, a phone gets a taller field of
 * view (to a point) instead of a slot of the room.
 */
function ResponsiveFov() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const aspect = useThree((s) => s.size.width / s.size.height)
  useEffect(() => {
    const wide = 62
    const across = 2 * Math.atan(Math.tan(MathUtils.degToRad(wide / 2)) * 1.25) // the width a 5:4 screen sees
    const fov = aspect >= 1.25 ? wide : Math.min(92, MathUtils.radToDeg(2 * Math.atan(Math.tan(across / 2) / aspect)))
    camera.fov = fov
    camera.updateProjectionMatrix()
  }, [camera, aspect])
  return null
}

export function Experience({ live = true }: { live?: boolean }) {
  const room = useStore((s) => s.room)
  const pet = usePet((s) => s.chosen)
  const memories = useStore((s) => s.memories)
  const layout = useLayout()
  const sunLight = useRef<DirectionalLight>(null)
  const low = useQuality((s) => s.low)
  // a new map size only takes once the old shadow map is thrown away
  useEffect(() => {
    const shadow = sunLight.current?.shadow
    if (!shadow?.map) return
    shadow.map.dispose()
    shadow.map = null
  }, [low])
  const win = layout?.window ?? "north"

  // the sun comes in through this room's window
  const sunPos = useMemo(() => SUN_LOCAL.clone().applyAxisAngle(UP, WALLS[win].rot).multiplyScalar(-9).toArray(), [win])

  // warm light from lamps and fairy lights (at most three, to keep it fast)
  const lamps = useMemo(() => {
    if (!layout) return []
    return layout.decor
      .map((d, index) => ({ d, index }))
      .filter(({ d }) => d.model in LAMPS)
      .sort((a, b) => LAMP_ORDER.indexOf(a.d.model) - LAMP_ORDER.indexOf(b.d.model))
      .slice(0, 3)
      .map(({ d, index }) => {
        const l = LAMPS[d.model as keyof typeof LAMPS]
        const r = d.rot ?? 0
        return { ...l, switchKey: `${room}:${index}`, pos: [d.pos[0] + Math.sin(r) * l.out, d.pos[1] + l.y, d.pos[2] + Math.cos(r) * l.out] as [number, number, number] }
      })
  }, [layout, room])
  // every lamp in the room, lit or not, for the room's overall glow after dark
  const lampKeys = useMemo(() => (layout ? layout.decor.flatMap((d, i) => (d.model in LAMPS || LIGHT_ONLY.includes(d.model) ? [`${room}:${i}`] : [])) : []), [layout, room])
  const curtainsDrawn = useHome((s) => !!s.curtains[room])
  const lightsState = useHome((s) => s.lights)

  // the sun dims while a cloud drifts across it, warms at golden hour and gives way to moonlight;
  // the room's fill light fades with it and a warm glow from the ceiling takes over after dark
  const ambientRef = useRef<AmbientLight>(null)
  const hemiRef = useRef<HemisphereLight>(null)
  const nightGlow = useRef<PointLight>(null)
  const scene = useThree((s) => s.scene)
  useFrame((_, dt) => {
    const { day, golden, night, overcast } = sky
    tickMood(dt)
    moodTint.lerp(moodWant.set(moodFx.tint), Math.min(1, dt * 0.8))
    homeFx.curtain = MathUtils.damp(homeFx.curtain, curtainsDrawn ? 0 : 1, 2.2, dt)
    const lit = lampKeys.length ? lampKeys.filter((k) => lightsState[k] !== false).length / lampKeys.length : 1
    homeFx.lamps = MathUtils.damp(homeFx.lamps, lit, 6, dt)
    const through = 0.22 + 0.78 * homeFx.curtain
    // the soft studio light that fills the room by day is most of what has to go at night
    scene.environmentIntensity = (1 - 0.72 * night) * (1 - 0.18 * overcast * day)
    const sun = sunLight.current
    if (sun) {
      sun.intensity = (2.4 * (0.35 + 0.65 * ambient.sun) * day * (1 - 0.6 * overcast) + 0.55 * night) * through * moodFx.sun
      sun.color.copy(SUN_DAY).lerp(SUN_GOLD, golden).lerp(moodTint, 0.35 * moodFx.amount).lerp(MOON, night)
    }
    if (ambientRef.current) ambientRef.current.intensity = 0.2 - 0.12 * night
    if (hemiRef.current) {
      hemiRef.current.intensity = 0.5 * (1 - 0.65 * night) * (1 - 0.15 * overcast)
      hemiRef.current.color.copy(SKY_DAY).lerp(SKY_NIGHT, night).lerp(moodTint, 0.6 * moodFx.amount)
    }
    // the room's warm glow after dark comes from its lamps: switch them all off and it's moonlight only
    if (nightGlow.current) {
      nightGlow.current.intensity = (1.5 * night + 0.6 * overcast * day + moodFx.glow) * (0.12 + 0.88 * homeFx.lamps)
      nightGlow.current.color.copy(CEILING).lerp(moodTint, moodFx.amount)
    }
    scene.environmentIntensity *= moodFx.fill * (0.55 + 0.45 * Math.max(homeFx.curtain * (1 - night), 0.6 + 0.4 * homeFx.lamps))
  })

  if (!layout) return null
  const def = layout.palette

  return (
    <>
      <color attach="background" args={[def.ceiling]} />
      <ambientLight ref={ambientRef} intensity={0.2} />
      <hemisphereLight ref={hemiRef} args={['#fff8f0', def.floor, 0.5]} />
      {/* always there (adding a light later would recompile every material), dark by day */}
      <pointLight ref={nightGlow} position={[0, 3.1, 0]} color="#ffcf99" intensity={0} distance={11} decay={1.4} />
      <AmbientDriver />
      <ResponsiveFov />
      <Soundscape live={live} />
      <directionalLight
        ref={sunLight}
        position={sunPos}
        intensity={2.4}
        color="#ffe4bd"
        castShadow
        shadow-mapSize={low ? [1024, 1024] : [2048, 2048]}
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
      {lamps.map((l, i) => (
        <Lamp key={`${room}-lamp-${i}`} {...l} />
      ))}

      {/* soft studio reflections for the gold, glass and glossy paint */}
      <Environment key={`${room}-${layout.room.palette}`} resolution={128} frames={1}>
        <Lightformer form="rect" intensity={1.3} color="#fff4e6" position={[0, 5, 0]} rotation-x={Math.PI / 2} scale={[8, 8, 1]} />
        <Lightformer form="rect" intensity={0.7} color={def.wall} position={[0, 1.8, -6]} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.7} color={def.wall} position={[0, 1.8, 6]} rotation-y={Math.PI} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#ffe6bf" position={[6, 1.8, 0]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#ffe6bf" position={[-6, 1.8, 0]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
      </Environment>

      <Suspense fallback={null}>
        <CameraRig />
        <RoomShell layout={layout} />

        {layout.decor.map((d, i) => (
          <Decor key={`${room}-decor-${i}`} room={room} index={i} name={d.model} accent={def.accent} position={d.pos} rotation={[0, d.rot ?? 0, 0]} lampKeys={lampKeys} userData={isSolid(d.model, d.pos[1]) ? { solid: true } : undefined} />
        ))}
        {layout.doors.map((d) => (
          <Door key={`${room}-${d.wall}-${d.to}`} door={d} color={def.accent} />
        ))}
        {layout.slots.map((slot, i) => (
          <Slot key={`${room}-${i}`} room={room} index={i} slot={slot} color={def.accent} />
        ))}
        {Object.values(memories)
          .filter((m) => m.room === room && layout.slots[m.slot])
          .map((m) => (
            <Item key={`${room}-${m.id}`} memory={m} slot={layout.slots[m.slot]} />
          ))}
      </Suspense>
      <Suspense fallback={null}>
        <Pet kind={pet} key={pet} />
        <Ball />
      </Suspense>

      <EffectComposer multisampling={low ? 2 : 4}>
        <N8AO halfRes quality={low ? 'performance' : 'medium'} aoRadius={0.45} distanceFalloff={0.6} intensity={2.4} color="#2a1a30" />
        <Bloom mipmapBlur luminanceThreshold={1} luminanceSmoothing={0.25} intensity={0.5} />
        <Vignette offset={0.3} darkness={0.4} />
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      </EffectComposer>
    </>
  )
}

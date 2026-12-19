import { Html } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Group, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Object3D } from 'three'
import { cam } from '../cam'
import { inspect } from '../inspect'
import { formatDate, KEEPSAKES, isSealed, type KeepsakeId } from '../memories'
import { fullness, usePet, type PetAction } from '../pet'
import { WALLS } from '../rooms'
import { getLayout, useStore } from '../store'
import { useModel } from './Model'

/**
 * Mochi, the house spirit. Wanders the room you're in, blinks, naps in the sunbeam, and comes when
 * clicked (the menu is ui/PetMenu). Everything here is driven per frame from a small state machine.
 */

const SCALE = 1.3

/** Where Mochi is right now (for the camera on the landing page tour). */
export const mochiAt = new Vector3()
const REACH = 2.35 // how far from the middle Mochi wanders (furniture lines the walls)
const WALK = 0.55
const RUN = 1.35

type Mode = 'idle' | 'walk' | 'sleep' | 'busy'

const LINES = {
  hello: ['Hi hi!', 'You called?', "I'm here!", 'Oh! Hello.'],
  pet: ['Mmm, right there.', 'Purrr... wait, do spirits purr?', 'Again! Again!', 'That tickles.'],
  full: ['One more? ...okay, just one.', "I'm so full. Worth it.", 'Crumbs everywhere. Sorry.'],
  hungry: ['I was starving!', 'Cookie! My favourite.', 'Nom nom nom.'],
  fetch: ['Got it!', 'Throw it again!', 'Fastest spirit in the house.'],
  nap: ['Just five minutes in the sun...', 'Zzz...'],
  dance: ['Look at my moves!', 'Wheee!'],
  empty: ["This room has no memories yet. Let's make one!"],
}
const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)]

function walkable(x: number, z: number, avoid: [number, number][]) {
  if (Math.abs(x) > REACH || Math.abs(z) > REACH) return false
  if (Math.hypot(x, z) < 0.85) return false // not underfoot
  return avoid.every(([ax, az]) => Math.hypot(x - ax, z - az) > 0.8)
}

function clampToFloor(x: number, z: number) {
  return [MathUtils.clamp(x, -REACH, REACH), MathUtils.clamp(z, -REACH, REACH)] as const
}

export function Mochi() {
  const room = useStore((s) => s.room)
  const root = useModel('mochi')
  const group = useRef<Group>(null)
  const [bubble, setBubble] = useState<string | null>(null)
  const say = usePet((s) => s.say)
  const sayAt = usePet((s) => s.sayAt)
  const action = usePet((s) => s.action)
  const actionAt = usePet((s) => s.actionAt)
  const [hearts, setHearts] = useState(0)
  const [hover, setHover] = useState(false)
  const [sleeping, setSleeping] = useState(false)

  const parts = useMemo(() => {
    const f = (n: string) => root.getObjectByName(n) as Object3D | undefined
    let tail: MeshStandardMaterial | null = null
    root.traverse((o) => {
      // a house spirit gives off a little light of its own, so it never looks grey in the shade
      if (o instanceof Mesh && /^(Fur|Feet)/.test((o.material as MeshStandardMaterial).name ?? '')) {
        const m = (o.material as MeshStandardMaterial).clone()
        m.emissive.set('#fff1e0')
        m.emissiveIntensity = 0.22
        o.material = m
      }
      if (o instanceof Mesh && (o.material as MeshStandardMaterial).name?.startsWith('Tail')) {
        tail = (o.material as MeshStandardMaterial).clone()
        tail.emissive.set('#ffd36b')
        o.material = tail
      }
    })
    return {
      body: f('body_pivot'),
      eyes: [f('eye_l_pivot'), f('eye_r_pivot')],
      feet: [f('foot_l_pivot'), f('foot_r_pivot')],
      arms: [f('arm_l_pivot'), f('arm_r_pivot')],
      sprout: f('sprout_pivot'),
      tail: f('tail_pivot'),
      tailMat: tail as MeshStandardMaterial | null,
    }
  }, [root])

  // props for tricks
  const ball = useRef<Mesh>(null)
  const cookie = useRef<Mesh>(null)

  const s = useRef({
    pos: new Vector3(1.4, 0, -1.2),
    heading: 0,
    mode: 'idle' as Mode,
    target: null as Vector3 | null,
    speed: WALK,
    until: 0,
    phase: 0,
    blinkAt: 2,
    blinkT: 0,
    // the current trick, step by step
    trick: null as null | { id: PetAction; step: number; t0: number; data?: Record<string, unknown> },
    ballAt: new Vector3(),
    ballFrom: new Vector3(),
    ballT: -1,
    holdingBall: false,
    wave: 0,
    squash: 0,
    glow: 0,
    spin: 0,
  })

  if (import.meta.env.DEV) (window as unknown as { __mochi: unknown }).__mochi = s.current // for poking at Mochi from the console

  // obstacles: furniture standing out in the room
  const avoid = useMemo(() => {
    const l = getLayout(room)
    return (l?.decor ?? []).map((d) => [d.pos[0], d.pos[2]] as [number, number]).filter(([x, z]) => Math.abs(x) < 3.2 && Math.abs(z) < 3.2)
  }, [room])

  // a fresh spot in each room you visit
  useEffect(() => {
    const st = s.current
    for (let i = 0; i < 40; i++) {
      const x = (Math.random() * 2 - 1) * REACH
      const z = (Math.random() * 2 - 1) * REACH
      if (walkable(x, z, avoid)) {
        st.pos.set(x, 0, z)
        break
      }
    }
    st.mode = 'idle'
    st.until = 1
    st.trick = null
    st.holdingBall = false
    st.ballT = -1
  }, [room, avoid])

  // speech bubbles fade after a few seconds
  useEffect(() => {
    if (!say) return setBubble(null)
    setBubble(say)
    const id = setTimeout(() => setBubble(null), 3600 + say.length * 40)
    return () => clearTimeout(id)
  }, [say, sayAt])

  const speak = (line: string) => usePet.getState().speak(line)

  /** Somewhere in front of the camera, on the floor, where Mochi can come to you. */
  const nearYou = () => {
    const d = 1.5
    const [x, z] = clampToFloor(cam.pos.x - Math.sin(cam.yaw) * d, cam.pos.z - Math.cos(cam.yaw) * d)
    return new Vector3(x, 0, z)
  }

  const sunSpot = () => {
    const win = getLayout(room)?.window ?? 'north'
    const a = WALLS[win].rot
    // the patch lands about two metres in from the window
    const [x, z] = clampToFloor(-Math.sin(a) * 2.0 + (Math.random() - 0.5) * 0.6, -Math.cos(a) * 2.0 + (Math.random() - 0.5) * 0.6)
    return new Vector3(x, 0, z)
  }

  // start a trick when one is chosen in the menu
  useEffect(() => {
    if (!action) return
    const st = s.current
    st.trick = { id: action, step: 0, t0: performance.now() / 1000 }
    st.mode = 'busy'
    st.target = null
    const pet = usePet.getState()
    if (action === 'pet') {
      setHearts((h) => h + 1)
      speak(pick(LINES.pet))
      pet.gain(1)
    }
    if (action === 'feed') {
      speak(fullness(pet.fedAt) > 0.7 ? pick(LINES.full) : pick(LINES.hungry))
      pet.feed()
      pet.gain(1)
    }
    if (action === 'nap') speak(pick(LINES.nap))
    if (action === 'come') speak(pick(LINES.hello))
    if (action === 'dance') speak(pick(LINES.dance))
    if (action === 'dig') {
      const st2 = useStore.getState()
      const here = Object.values(st2.memories).filter((m) => m.room === st2.room && !(isSealed(m) && m.kind === 'capsule'))
      if (!here.length) {
        speak(LINES.empty[0])
        st.trick = null
        st.mode = 'idle'
        st.until = 0
      } else {
        // the oldest things are the ones we forget
        const sorted = here.sort((a, b) => a.createdAt - b.createdAt)
        const m = Math.random() < 0.6 ? sorted[0] : pick(sorted)
        const slot = getLayout()?.slots[m.slot]
        st.trick.data = { id: m.id, x: slot?.pos[0] ?? 0, z: slot?.pos[2] ?? 0, title: m.title, at: m.createdAt }
        speak('Sniff sniff... this way!')
      }
      pet.gain(1)
    }
    if (action === 'gift') {
      const fresh = Date.now() - pet.giftAt > 20 * 3_600_000
      if (!fresh) {
        speak('I already gave you something today. Come back tomorrow?')
        st.trick = { id: 'dance', step: 0, t0: performance.now() / 1000 }
      } else {
        const st2 = useStore.getState()
        const boxes = Object.values(st2.memories).filter((m) => m.kind === 'box')
        const box = boxes.find((b) => b.room === st2.room) ?? pick(boxes)
        const sticker = pick(Object.keys(KEEPSAKES) as KeepsakeId[])
        if (box) {
          st2.addThing(box.id, { text: `A present from Mochi: ${KEEPSAKES[sticker].toLowerCase()}.`, sticker })
          speak(`I found a ${KEEPSAKES[sticker].toLowerCase()} behind the sofa! I put it in "${box.title}".`)
          usePet.setState({ giftAt: Date.now() })
        } else speak('I found something, but there are no boxes to put it in. Make one?')
        pet.gain(2)
      }
    }
    if (action === 'fetch') {
      // throw the ball from where you stand to somewhere on the floor
      let to = new Vector3()
      for (let i = 0; i < 30; i++) {
        const a = cam.yaw + (Math.random() - 0.5) * 1.2
        const d = 1.6 + Math.random() * 1.2
        const [x, z] = clampToFloor(cam.pos.x - Math.sin(a) * d, cam.pos.z - Math.cos(a) * d)
        to = new Vector3(x, 0.07, z)
        if (walkable(x, z, avoid)) break
      }
      st.ballFrom.set(cam.pos.x, 1.2, cam.pos.z)
      st.ballAt.copy(to)
      st.ballT = 0
      st.holdingBall = false
      speak('Ooh, ball!')
    }
    usePet.getState().act(null)
  }, [action, actionAt, avoid])

  useFrame((state, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.05)
    const st = s.current
    const t = state.clock.elapsedTime
    const now = performance.now() / 1000

    const goTo = (target: Vector3, speed: number) => {
      st.target = target
      st.speed = speed
    }

    // ---------------------------------------------------------------- decide
    const trick = st.trick
    if (trick) {
      const age = now - trick.t0
      switch (trick.id) {
        case 'pet':
          st.target = null
          st.squash = Math.sin(age * 14) * 0.08 * Math.max(0, 1 - age / 1.6)
          if (age > 1.8) st.trick = null
          break
        case 'feed':
          st.target = null
          if (cookie.current) {
            cookie.current.visible = age < 2.6
            const fall = Math.max(0, 1 - age / 0.5)
            cookie.current.position.set(st.pos.x + Math.sin(st.heading) * 0.2, 0.02 + fall * 0.6, st.pos.z + Math.cos(st.heading) * 0.2)
            cookie.current.scale.setScalar(Math.max(0.05, 1 - Math.max(0, age - 0.6) / 2))
          }
          st.squash = age > 0.6 && age < 2.6 ? Math.abs(Math.sin(age * 12)) * 0.07 : 0
          if (age > 2.8) st.trick = null
          break
        case 'nap':
          if (trick.step === 0) {
            goTo(sunSpot(), WALK)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            trick.step = 2
            st.mode = 'sleep'
            st.until = now + 14
            st.trick = null
          }
          break
        case 'dance':
          st.target = null
          st.spin = age < 3.5 ? age * 7 : 0
          st.squash = Math.sin(age * 16) * 0.06
          st.wave = age < 3.5 ? 1 : 0
          if (age > 3.6) {
            st.trick = null
            st.spin = 0
            st.wave = 0
            usePet.getState().gain(1)
          }
          break
        case 'gift':
          st.trick = null
          break
        case 'come':
          if (trick.step === 0) {
            goTo(nearYou(), RUN)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            st.wave = 1
            trick.step = 2
            trick.t0 = now
          } else if (trick.step === 2 && now - trick.t0 > 2.2) {
            st.wave = 0
            st.trick = null
            st.mode = 'idle'
            st.until = now + 6
          }
          break
        case 'fetch':
          if (trick.step === 0 && st.ballT >= 1) {
            goTo(st.ballAt.clone().setY(0), RUN)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            st.holdingBall = true
            goTo(nearYou(), RUN)
            trick.step = 2
          } else if (trick.step === 2 && !st.target) {
            st.holdingBall = false
            st.ballAt.set(st.pos.x + Math.sin(st.heading) * 0.22, 0.07, st.pos.z + Math.cos(st.heading) * 0.22)
            speak(pick(LINES.fetch))
            usePet.getState().gain(2)
            st.trick = null
            st.mode = 'idle'
            st.until = now + 3
          }
          break
        case 'dig': {
          const d = trick.data as { id: string; x: number; z: number; title: string; at: number } | undefined
          if (!d) {
            st.trick = null
            break
          }
          st.glow = 1
          if (trick.step === 0) {
            const [x, z] = clampToFloor(d.x * 0.75, d.z * 0.75)
            goTo(new Vector3(x, 0, z), RUN)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            trick.step = 2
            trick.t0 = now
            speak(`Remember this? "${d.title}", from ${formatDate(d.at)}.`)
          } else if (trick.step === 2) {
            st.squash = Math.abs(Math.sin((now - trick.t0) * 10)) * 0.1
            if (now - trick.t0 > 1.6) {
              st.trick = null
              st.glow = 0
              st.squash = 0
              if (useStore.getState().phase === 'idle') inspect(d.id)
            }
          }
          break
        }
      }
    } else if (st.mode === 'busy') {
      st.mode = 'idle'
      st.until = now + 2
    }

    // wander when nothing else is going on
    if (!st.trick && st.mode === 'idle' && !st.target && now > st.until) {
      if (Math.random() < 0.12) {
        goTo(sunSpot(), WALK)
        st.mode = 'walk'
        st.until = -1 // nap on arrival
      } else {
        for (let i = 0; i < 30; i++) {
          const a = Math.random() * Math.PI * 2
          const d = 0.8 + Math.random() * 1.6
          const x = st.pos.x + Math.cos(a) * d
          const z = st.pos.z + Math.sin(a) * d
          if (walkable(x, z, avoid)) {
            goTo(new Vector3(x, 0, z), WALK)
            st.mode = 'walk'
            break
          }
        }
      }
    }
    if (st.mode === 'sleep' && now > st.until) {
      st.mode = 'idle'
      st.until = now + 2
    }

    // ---------------------------------------------------------------- move
    let moving = false
    if (st.target) {
      const dx = st.target.x - st.pos.x
      const dz = st.target.z - st.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < 0.05) {
        st.target = null
        if (st.mode === 'walk') {
          if (st.until === -1) {
            st.mode = 'sleep'
            st.until = now + 10 + Math.random() * 8
          } else {
            st.mode = 'idle'
            st.until = now + 2 + Math.random() * 5
          }
        }
      } else {
        const want = Math.atan2(dx, dz)
        let diff = want - st.heading
        diff = Math.atan2(Math.sin(diff), Math.cos(diff))
        st.heading += diff * Math.min(1, dt * 8)
        if (Math.abs(diff) < 1.2) {
          const step = Math.min(dist, st.speed * dt)
          st.pos.x += (dx / dist) * step
          st.pos.z += (dz / dist) * step
          moving = true
        }
      }
    } else if (st.mode === 'idle' || (st.trick && st.trick.id !== 'dance')) {
      // idle: turn to look at you
      const want = Math.atan2(cam.pos.x - st.pos.x, cam.pos.z - st.pos.z)
      let diff = want - st.heading
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      st.heading += diff * Math.min(1, dt * 2.5)
    }

    // ---------------------------------------------------------------- animate
    if (moving) st.phase += dt * (st.speed > 1 ? 16 : 11)
    const hop = moving ? Math.abs(Math.sin(st.phase)) * (st.speed > 1 ? 0.07 : 0.04) : 0
    const asleep = st.mode === 'sleep'
    if (asleep !== sleeping) setSleeping(asleep)
    const breathe = Math.sin(t * (asleep ? 1.6 : 2.6)) * (asleep ? 0.035 : 0.018)
    const sq = st.squash + breathe + (asleep ? -0.08 : 0)

    g.position.set(st.pos.x, hop, st.pos.z)
    mochiAt.copy(st.pos)
    g.rotation.y = st.heading + st.spin
    if (parts.body) {
      parts.body.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5)
      parts.body.rotation.z = moving ? Math.sin(st.phase) * 0.08 : asleep ? 0.18 : Math.sin(t * 0.7) * 0.03
    }
    parts.feet.forEach((f, i) => f && (f.rotation.x = moving ? Math.sin(st.phase + i * Math.PI) * 0.6 : 0))
    const waving = st.wave > 0 || (usePet.getState().menu && !asleep)
    parts.arms.forEach((a, i) => {
      if (!a) return
      // arm_r (+x) raises with +z, arm_l with -z
      const target = waving && (i === 1 || st.spin) ? 1.55 + Math.sin(t * 12) * 0.35 : moving ? Math.sin(st.phase + i * Math.PI) * 0.4 : 0
      a.rotation.z = MathUtils.damp(a.rotation.z, (i === 0 ? -1 : 1) * target, 10, dt)
    })
    if (parts.sprout) parts.sprout.rotation.z = Math.sin(t * 2.2) * 0.15 + (moving ? Math.sin(st.phase) * 0.2 : 0)
    if (parts.tail) parts.tail.rotation.y = Math.sin(t * (st.glow ? 14 : 4)) * 0.35

    // blink, or keep the eyes shut while asleep
    st.blinkT -= dt
    if (t > st.blinkAt) {
      st.blinkT = 0.13
      st.blinkAt = t + 2 + Math.random() * 4
    }
    const lid = asleep ? 0.08 : st.blinkT > 0 ? 0.12 : 1
    parts.eyes.forEach((e) => e && (e.scale.y = MathUtils.damp(e.scale.y, lid, 30, dt)))

    // the tail lights up when sniffing out a memory, and glows softly in the dark otherwise
    if (parts.tailMat) parts.tailMat.emissiveIntensity = MathUtils.damp(parts.tailMat.emissiveIntensity, st.glow ? 3 + Math.sin(t * 9) : 0.35, 6, dt)

    // the ball: flying, lying on the floor, or carried
    const b = ball.current
    if (b) {
      b.visible = st.ballT >= 0
      if (st.ballT >= 0 && st.ballT < 1) {
        st.ballT = Math.min(1, st.ballT + dt / 0.9)
        const k = st.ballT
        b.position.lerpVectors(st.ballFrom, st.ballAt, k)
        b.position.y += Math.sin(k * Math.PI) * 0.8 * (1 - k * 0.3)
      } else if (st.holdingBall) {
        b.position.set(st.pos.x + Math.sin(st.heading) * 0.16, 0.2 + hop, st.pos.z + Math.cos(st.heading) * 0.16)
      } else b.position.copy(st.ballAt)
    }
  })

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (useStore.getState().phase !== 'idle') return
    const st = s.current
    if (st.mode === 'sleep') {
      st.mode = 'idle'
      st.until = performance.now() / 1000 + 3
      usePet.getState().speak('Mm? Oh, it\'s you!')
    } else usePet.getState().speak(pick(LINES.hello))
    st.target = null
    if (st.mode === 'walk') st.mode = 'idle'
    usePet.getState().setMenu(true)
  }

  return (
    <>
      <group
        ref={group}
        scale={SCALE * (hover ? 1.05 : 1)}
        onClick={click}
        onPointerOver={(e) => {
          e.stopPropagation()
          setHover(true)
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          setHover(false)
          document.body.style.cursor = ''
        }}
      >
        <primitive object={root} />
        {/* a bigger, invisible target so Mochi is easy to click */}
        <mesh position={[0, 0.2, 0]} visible={false}>
          <sphereGeometry args={[0.24, 10, 8]} />
        </mesh>
        {bubble && (
          <Html position={[0, 0.5, 0]} center zIndexRange={[20, 0]} className="mochi-say-wrap">
            <p className="mochi-say">{bubble}</p>
          </Html>
        )}
        {sleeping && (
          <Html position={[0.18, 0.5, 0]} center zIndexRange={[20, 0]}>
            <span className="mochi-zzz" aria-hidden>
              z<span>z</span>
              <span>z</span>
            </span>
          </Html>
        )}
        {hearts > 0 && (
          <Html position={[0, 0.5, 0]} center zIndexRange={[20, 0]} key={hearts}>
            <span className="mochi-hearts" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          </Html>
        )}
      </group>

      <mesh ref={ball} visible={false} castShadow>
        <sphereGeometry args={[0.07, 20, 14]} />
        <meshStandardMaterial color="#f48fb1" roughness={0.5} />
      </mesh>
      <mesh ref={cookie} visible={false} castShadow>
        <cylinderGeometry args={[0.07, 0.07, 0.025, 20]} />
        <meshStandardMaterial color="#d9a066" roughness={0.8} />
      </mesh>
    </>
  )
}

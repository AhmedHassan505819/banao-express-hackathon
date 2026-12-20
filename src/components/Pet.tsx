import { Html } from '@react-three/drei'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BackSide,
  CanvasTexture,
  Group,
  InstancedMesh,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three'
import { cam } from '../cam'
import { inspect } from '../inspect'
import { formatDate, KEEPSAKES, isSealed, type KeepsakeId } from '../memories'
import { fullness, PETS, usePet, type PetAction, type PetKind } from '../pet'
import { BALL_R, dropBall, handAt, nearYou, openFloor, petAt, steer, throwBall, toy, walkable } from '../petWorld'
import { WALLS } from '../rooms'
import { sfx } from '../sound/sfx'
import { getLayout, useStore } from '../store'
import { useModel } from './Model'

/**
 * The pets: Mochi the house spirit and Dango the puppy. Both wander the room you're in, on feet that
 * stay planted while they walk (the stride is worked out from the speed), with a soft contact shadow
 * underneath. They race for the ball when you throw it, eat treats bite by bite, nap in the sun and
 * come when clicked (the menu is ui/PetMenu). Each frame runs a small state machine, then poses the rig.
 */

const SCALE = 1.3
const G = 9.8

interface Spec {
  walk: number
  run: number
  trot: number
  turn: number
  /** Where a carried ball sits, in the model's own space. */
  mouth: [number, number, number]
  /** How far in front a dropped treat lands. */
  treat: number
  shadow: [number, number]
  /** Height of the speech bubble, in the model's own space. */
  top: number
}

const SPEC: Record<PetKind, Spec> = {
  mochi: { walk: 0.5, run: 1.3, trot: 0.9, turn: 6, mouth: [0, 0.13, 0.235], treat: 0.36, shadow: [0.6, 0.6], top: 0.5 },
  dango: { walk: 0.6, run: 1.75, trot: 1.05, turn: 8, mouth: [0, 0.305, 0.3], treat: 0.46, shadow: [0.52, 0.82], top: 0.58 },
}

const LINES: Record<PetKind, Record<string, string[]>> = {
  mochi: {
    hello: ['Hi hi!', 'You called?', "I'm here!", 'Oh! Hello.'],
    pet: ['Mmm, right there.', 'Purrr... wait, do spirits purr?', 'Again! Again!', 'That tickles.'],
    full: ['One more? ...okay, just one.', "I'm so full. Worth it.", 'Crumbs everywhere. Sorry.'],
    hungry: ['I was starving!', 'Cookie! My favourite.', 'Mmm, still warm.'],
    fetch: ['Got it!', 'Throw it again!', 'Fastest spirit in the house.'],
    lost: ['Dango is too fast...', 'I let him win. Obviously.'],
    ball: ['Ooh, throw it!', 'Is that for me?'],
    nap: ['Just five minutes in the sun...', 'Zzz...'],
    dance: ['Look at my moves!', 'Wheee!'],
    wake: ["Mm? Oh, it's you!"],
  },
  dango: {
    hello: ['Woof! Hi!', 'Arf? You called?', 'Is it walkies? Is it?!', 'Hi hi hi hi!'],
    pet: ['Ooh, behind the ears!', 'Best scratches ever.', 'My leg is kicking by itself!', 'Don\u2019t stop!'],
    full: ['One more? ...okay, just one.', 'So full. Worth it.', 'Crumbs everywhere. Sorry!'],
    hungry: ['Snack! Snack! Snack!', 'You are the best human.', 'Crunchy! Again?'],
    fetch: ['Got it! Again!', 'Throw it further!', 'I am SO fast.'],
    lost: ['Mochi beat me! Rematch!', 'Hey! That was my ball!'],
    ball: ['Ball! Ball! BALL!', 'Throw it throw it throw it!'],
    nap: ['Curling up right here...', 'Zzz...'],
    dance: ['Watch me chase my tail!', 'Wag wag wag!'],
    wake: ['Huh? Oh! Hi!'],
  },
}
const EMPTY = "This room has no memories yet. Let's make one!"
const pick = <T,>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)]
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const smooth = (x: number) => x * x * (3 - 2 * x)

/** The soft dark patch under a pet that keeps it on the floor. */
function shadowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(40,20,48,0.78)')
  grad.addColorStop(0.42, 'rgba(40,20,48,0.6)')
  grad.addColorStop(0.75, 'rgba(40,20,48,0.22)')
  grad.addColorStop(1, 'rgba(40,20,48,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return new CanvasTexture(c)
}
let shadowMap: CanvasTexture | null = null

const ink = new MeshBasicMaterial({ color: '#3a2a4a', side: BackSide })
const CRUMBS = 24

type Trick = { id: PetAction | 'chase'; step: number; t0: number; data?: Record<string, unknown> }

export function Pet({ kind }: { kind: PetKind }) {
  const spec = SPEC[kind]
  const lines = LINES[kind]
  const room = useStore((s) => s.room)
  const root = useModel(kind)
  const group = useRef<Group>(null)
  const shadow = useRef<Mesh>(null)
  const treat = useRef<Group>(null)
  const crumbs = useRef<InstancedMesh>(null)
  const [bubble, setBubble] = useState<string | null>(null)
  const say = usePet((s) => (s.sayPet === kind ? s.say : null))
  const sayAt = usePet((s) => s.sayAt)
  const action = usePet((s) => (s.actionPet === kind ? s.action : null))
  const actionAt = usePet((s) => s.actionAt)
  const [hearts, setHearts] = useState(0)
  const [hover, setHover] = useState(false)
  const [sleeping, setSleeping] = useState(false)
  const map = useMemo(() => (shadowMap ??= shadowTexture()), [])

  const parts = useMemo(() => {
    const f = (n: string) => root.getObjectByName(n) ?? undefined
    let tail: MeshStandardMaterial | null = null
    root.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const m = o.material as MeshStandardMaterial
      // a house spirit gives off a faint light of its own, so it never looks grey in the shade
      if (kind === 'mochi' && /^(Fur|Feet)/.test(m.name ?? '')) {
        const c = m.clone()
        c.emissive.set('#fff1e0')
        c.emissiveIntensity = 0.1
        o.material = c
      }
      if (kind === 'mochi' && m.name?.startsWith('Tail')) {
        tail = m.clone()
        tail.emissive.set('#ffd36b')
        o.material = tail
      }
    })
    const base = (o?: Object3D) => (o ? o.position.clone() : new Vector3())
    const legs = ['fl', 'fr', 'bl', 'br'].map((n) => f(`leg_${n}_pivot`))
    const feet = [f('foot_l_pivot'), f('foot_r_pivot')]
    const body = f('body_pivot')
    return {
      body,
      bodyAt: base(body),
      head: f('head_pivot'),
      eyes: [f('eye_l_pivot'), f('eye_r_pivot')],
      feet,
      feetAt: feet.map(base),
      legs,
      legsAt: legs.map(base),
      arms: [f('arm_l_pivot'), f('arm_r_pivot')],
      ears: [f('ear_l_pivot'), f('ear_r_pivot')],
      sprout: f('sprout_pivot'),
      tail: f('tail_pivot'),
      tongue: f('tongue_pivot'),
      tailMat: tail as MeshStandardMaterial | null,
    }
  }, [root, kind])

  const s = useRef({
    pos: new Vector3(kind === 'mochi' ? 1.4 : -1.2, 0, kind === 'mochi' ? -1.2 : 1.3),
    heading: 0,
    speed: 0,
    maxSpeed: spec.walk,
    turnRate: 0,
    target: null as Vector3 | null,
    arrive: 0.06,
    mode: 'idle' as 'idle' | 'walk' | 'sleep' | 'busy',
    until: 1,
    gait: 0,
    stuckAt: new Vector3(),
    stuckT: 0,
    stuckCheck: 0,
    blinkAt: 2,
    blinkT: 0,
    trick: null as Trick | null,
    seenThrows: toy.throws,
    look: null as Vector3 | null,
    // pose, eased toward each frame
    squash: 0,
    wave: 0,
    spin: 0,
    glow: 0,
    lean: 0,
    leanTo: 0,
    bite: 0,
    happy: 0,
    excite: 0,
    tongue: 0,
    sit: 0,
    sitTo: 0,
    lie: 0,
    dig: 0,
    kick: 0,
    jumpY: 0,
    jumpV: 0,
    hopAt: 0,
    earAng: [0, 0],
    earVel: [0, 0],
    lastBob: 0,
    shouted: false,
    // the treat
    treatFrom: new Vector3(),
    treatAt: new Vector3(),
    treatT: -1,
    treatSize: 1,
    // crumbs
    crumbP: Array.from({ length: CRUMBS }, () => new Vector3(0, -1, 0)),
    crumbV: Array.from({ length: CRUMBS }, () => new Vector3()),
    crumbLife: new Float32Array(CRUMBS),
    crumbNext: 0,
  })
  const st0 = s.current
  if (import.meta.env.DEV) ((window as unknown as Record<string, unknown>)[`__${kind}`] = st0) // for poking at from the console

  // a fresh spot in each room you visit
  useEffect(() => {
    const st = s.current
    const place = () => {
      for (let i = 0; i < 60; i++) {
        const x = (Math.random() * 2 - 1) * 2.6
        const z = (Math.random() * 2 - 1) * 2.6
        if (Math.hypot(x, z) > 1 && walkable(x, z, 0.3)) {
          st.pos.set(x, 0, z)
          return
        }
      }
    }
    place()
    st.heading = Math.random() * Math.PI * 2
    st.mode = 'idle'
    st.until = performance.now() / 1000 + 1
    st.trick = null
    st.target = null
    st.speed = 0
    st.treatT = -1
    // once the room's furniture has been measured, make sure nobody's standing inside the sofa
    const id = setTimeout(() => {
      if (!walkable(st.pos.x, st.pos.z, 0.25)) place()
    }, 800)
    return () => clearTimeout(id)
  }, [room])

  // speech bubbles fade after a few seconds
  useEffect(() => {
    if (!say) return setBubble(null)
    setBubble(say)
    const id = setTimeout(() => setBubble(null), 3600 + say.length * 40)
    return () => clearTimeout(id)
  }, [say, sayAt])

  const speak = (line: string) => usePet.getState().speak(line, kind)
  const voice = (n = 2) => (kind === 'dango' ? sfx.yip(n) : sfx.happy())

  const sunSpot = () => {
    const win = getLayout(room)?.window ?? 'north'
    const a = WALLS[win].rot
    // the patch of sun lands about two metres in from the window; the two pets share it
    const side = kind === 'mochi' ? -0.35 : 0.35
    return openFloor(-Math.sin(a) * 2 + Math.cos(a) * side, -Math.cos(a) * 2 - Math.sin(a) * side, 0.3)
  }

  /** Where the ball sits when this pet carries it. */
  const mouthAt = (out: Vector3) => {
    const st = s.current
    const [mx, my, mz] = spec.mouth
    const lean = st.lean * (kind === 'mochi' ? 0.06 : 0.1)
    const c = Math.cos(st.heading)
    const sn = Math.sin(st.heading)
    const z = mz * SCALE
    return out.set(st.pos.x + sn * z + c * mx, (my - lean) * SCALE + st.jumpY, st.pos.z + c * z - sn * mx)
  }

  // start a trick when one is chosen in the menu
  useEffect(() => {
    if (!action) return
    const st = s.current
    const now = performance.now() / 1000
    const pet = usePet.getState()
    const bond = pet.bond[kind]
    usePet.getState().act(null, kind)
    if (action === 'fetch') {
      // you throw it for them: somewhere in front of you, on open floor
      const a = cam.yaw + (Math.random() - 0.5) * 0.9
      const d = 2 + Math.random() * 1.2
      throwBall(new Vector3(cam.pos.x - Math.sin(a) * d, 0, cam.pos.z - Math.cos(a) * d))
      return
    }
    st.trick = { id: action, step: 0, t0: now }
    st.mode = 'busy'
    st.target = null
    if (action === 'pet') {
      setHearts((h) => h + 1)
      speak(pick(lines.pet))
      pet.gain(1, kind)
    }
    if (action === 'feed') st.trick.data = { full: fullness(bond.fedAt) > 0.7 }
    if (action === 'nap') speak(pick(lines.nap))
    if (action === 'come') speak(pick(lines.hello))
    if (action === 'dance') speak(pick(lines.dance))
    if (action === 'dig') {
      const s2 = useStore.getState()
      const here = Object.values(s2.memories).filter((m) => m.room === s2.room && !(isSealed(m) && m.kind === 'capsule'))
      if (!here.length) {
        speak(EMPTY)
        st.trick = null
        st.mode = 'idle'
      } else {
        // the oldest things are the ones we forget
        const sorted = here.sort((a, b) => a.createdAt - b.createdAt)
        const m = Math.random() < 0.6 ? sorted[0] : pick(sorted)
        const slot = getLayout()?.slots[m.slot]
        st.trick.data = { id: m.id, x: slot?.pos[0] ?? 0, z: slot?.pos[2] ?? 0, title: m.title, at: m.createdAt }
        speak(kind === 'dango' ? 'Sniff sniff... I smell something!' : 'Sniff sniff... this way!')
      }
      pet.gain(1, kind)
    }
    if (action === 'gift') {
      const fresh = Date.now() - bond.giftAt > 20 * 3_600_000
      if (!fresh) {
        speak('I already gave you something today. Come back tomorrow?')
        st.trick = { id: 'dance', step: 0, t0: now }
      } else {
        const s2 = useStore.getState()
        const boxes = Object.values(s2.memories).filter((m) => m.kind === 'box')
        const box = boxes.find((b) => b.room === s2.room) ?? (boxes.length ? pick(boxes) : undefined)
        const sticker = pick(Object.keys(KEEPSAKES) as KeepsakeId[])
        const what = KEEPSAKES[sticker].toLowerCase()
        if (box) {
          s2.addThing(box.id, { text: `A present from ${PETS[kind].name}: ${what}.`, sticker })
          speak(kind === 'dango' ? `I dug up a ${what} in the garden! It's in "${box.title}" now.` : `I found a ${what} behind the sofa! I put it in "${box.title}".`)
          pet.gave(kind)
        } else speak('I found something, but there are no boxes to put it in. Make one?')
        pet.gain(2, kind)
      }
    }
  }, [action, actionAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const tmp = useMemo(() => ({ dir: new Vector3(), v: new Vector3(), dummy: new Object3D() }), [])

  useFrame((state, dtRaw) => {
    const g = group.current
    if (!g) return
    const dt = Math.min(dtRaw, 0.05)
    const st = s.current
    const t = state.clock.elapsedTime
    const now = performance.now() / 1000

    const goTo = (target: Vector3, speed: number, arrive = 0.06) => {
      st.target = target
      st.maxSpeed = speed
      st.arrive = arrive
      st.stuckT = 0
    }
    const done = (rest = 2 + Math.random() * 3) => {
      st.trick = null
      st.mode = 'idle'
      st.until = now + rest
      st.target = null
      st.leanTo = 0
      st.sitTo = 0
      st.wave = 0
      st.spin = 0
      st.glow = 0
      st.dig = 0
    }
    const hop = (v: number) => {
      if (st.jumpY <= 0.001) {
        st.jumpV = v
        st.jumpY = 0.0011
      }
    }

    // ---------------------------------------------------------------- the ball
    // a throw: everyone who's free gives chase
    if (toy.throws !== st.seenThrows) {
      st.seenThrows = toy.throws
      const busy = st.trick && ['feed', 'dig', 'gift', 'pet'].includes(st.trick.id)
      const wakes = st.mode !== 'sleep' || kind === 'dango' || Math.random() < 0.4
      if (toy.from === 'you' && !busy && wakes) {
        if (st.mode === 'sleep') st.lie = Math.min(st.lie, 0.6)
        st.trick = { id: 'chase', step: 0, t0: now }
        st.mode = 'busy'
        st.target = null
        st.shouted = false
      }
    }
    // the ball in your hand: watch it, wag, bounce
    const watching = toy.mode === 'held' && (!st.trick || st.trick.id === 'chase') && (st.mode !== 'sleep' || kind === 'dango')
    if (watching) {
      if (st.mode === 'sleep') {
        st.mode = 'idle'
        speak(pick(lines.wake))
      }
      st.trick = null
      if (st.mode === 'walk') st.mode = 'idle'
      st.target = null
      st.look = toy.pos
      st.excite = MathUtils.damp(st.excite, 1, 4, dt)
      if (now > st.hopAt) {
        hop(kind === 'mochi' ? 1.25 : 0.75)
        st.hopAt = now + (kind === 'mochi' ? 0.55 : 0.42) + Math.random() * 0.25
        if (kind === 'dango' && Math.random() < 0.35) sfx.yip(1)
      }
      if (!st.shouted) {
        st.shouted = true
        if (kind === 'dango' || Math.random() < 0.5) speak(pick(lines.ball))
      }
    } else if (!st.trick) st.excite = MathUtils.damp(st.excite, 0, 1.5, dt)

    // ---------------------------------------------------------------- decide
    const trick = st.trick
    if (trick) {
      const age = now - trick.t0
      switch (trick.id) {
        case 'chase': {
          st.excite = 1
          if (toy.mode === 'held') {
            done(1)
            break
          }
          if (toy.mode === 'carried' && toy.by !== kind && trick.step < 2) {
            // someone else got there first
            if (Math.random() < 0.6) speak(pick(lines.lost))
            st.excite = 0.2
            done(2)
            break
          }
          if (trick.step === 0) {
            // wind up: a crouch, eyes on the ball
            st.look = toy.pos
            st.squash = -0.1 * Math.sin(Math.min(1, age / 0.25) * Math.PI)
            if (age > 0.25) {
              trick.step = 1
              trick.t0 = now
              if (kind === 'dango') sfx.yip(1)
            }
          } else if (trick.step === 1) {
            if (toy.mode !== 'flying' && toy.mode !== 'rest') {
              done(1)
              break
            }
            // run to where the ball is going to be, not where it was
            const ahead = Math.min(0.5, toy.pos.distanceTo(st.pos) / spec.run)
            const aim = new Vector3(toy.pos.x + toy.vel.x * ahead, 0, toy.pos.z + toy.vel.z * ahead)
            goTo(aim, spec.run, 0.01)
            st.look = null
            const d = Math.hypot(toy.pos.x - st.pos.x, toy.pos.z - st.pos.z)
            const reach = spec.mouth[2] * SCALE + BALL_R + 0.08
            const low = toy.pos.y < 0.28 && Math.hypot(toy.vel.x, toy.vel.z) < 3
            if ((d < reach && low) || (st.stuckT > 1.2 && d < 0.7 && low)) {
              toy.mode = 'carried'
              toy.by = kind
              toy.vel.set(0, 0, 0)
              sfx.pop()
              trick.step = 2
              trick.t0 = now
              st.target = null
              st.leanTo = 1
            }
          } else if (trick.step === 2) {
            // scoop it up
            if (age > 0.3) {
              st.leanTo = 0
              trick.step = 3
              goTo(nearYou(1.15), spec.trot, 0.08)
            }
          } else if (trick.step === 3) {
            if (!st.target) {
              trick.step = 4
              trick.t0 = now
              st.leanTo = 0.8
            }
          } else if (trick.step === 4) {
            st.look = cam.pos
            if (age > 0.3) {
              // drop it at your feet with a little bounce toward you
              const m = mouthAt(new Vector3())
              const d = tmp.v.set(cam.pos.x - st.pos.x, 0, cam.pos.z - st.pos.z).normalize()
              dropBall(m, new Vector3(d.x * 0.7, 0.9, d.z * 0.7), kind)
              st.leanTo = 0
              speak(pick(lines.fetch))
              voice(2)
              usePet.getState().gain(2, kind)
              trick.step = 5
              trick.t0 = now
              st.sitTo = 1
              st.tongue = 1
            }
          } else if (age > 1.6) {
            done(3)
          }
          break
        }
        case 'pet':
          st.target = null
          st.look = cam.pos
          st.squash = Math.sin(age * 14) * 0.07 * Math.max(0, 1 - age / 1.6)
          st.happy = 1
          st.kick = age < 1.6 ? 1 : 0
          if (age > 1.8) {
            st.kick = 0
            done(3)
          }
          break
        case 'feed': {
          st.target = null
          st.look = st.treatT >= 0 ? st.treatAt : cam.pos
          if (trick.step === 0) {
            // the treat is tossed from your hand and lands just in front
            const c = Math.cos(st.heading)
            const sn = Math.sin(st.heading)
            handAt(st.treatFrom)
            st.treatAt.set(st.pos.x + sn * spec.treat, 0, st.pos.z + c * spec.treat)
            st.treatT = 0
            st.treatSize = 1
            sfx.pop()
            trick.step = 1
            trick.t0 = now
            st.excite = 1
          } else if (trick.step === 1) {
            if (now > st.hopAt && age < 0.55) {
              hop(kind === 'mochi' ? 1.2 : 0.7)
              st.hopAt = now + 0.4
            }
            if (age > 0.75) {
              trick.step = 2
              trick.t0 = now
              st.leanTo = 1
              st.excite = 0.5
            }
          } else if (trick.step === 2) {
            // four bites, crumbs flying
            const bites = Math.floor((age - 0.3) / 0.55) + 1
            const taken = Number(trick.data?.bites ?? 0)
            if (age > 0.3 && bites > taken && taken < 4) {
              trick.data = { ...trick.data, bites: taken + 1 }
              st.bite = 1
              st.treatSize = [0.74, 0.5, 0.28, 0][taken]
              sfx.nom()
              for (let i = 0; i < 6; i++) {
                const k = st.crumbNext++ % CRUMBS
                st.crumbP[k].set(st.treatAt.x, 0.04, st.treatAt.z)
                const a = Math.random() * Math.PI * 2
                st.crumbV[k].set(Math.cos(a) * (0.3 + Math.random() * 0.5), 0.9 + Math.random() * 0.8, Math.sin(a) * (0.3 + Math.random() * 0.5))
                st.crumbLife[k] = 1
              }
            }
            if (taken >= 4 && age > 0.3 + 4 * 0.55) {
              st.treatT = -1
              st.leanTo = 0
              trick.step = 3
              trick.t0 = now
              setHearts((h) => h + 1)
              const p = usePet.getState()
              speak(pick(trick.data?.full ? lines.full : lines.hungry))
              p.feed(kind)
              p.gain(1, kind)
              voice(1)
            }
          } else {
            // chewing, very pleased
            st.happy = 1
            st.sitTo = 1
            st.squash = Math.abs(Math.sin(age * 11)) * 0.05 * Math.max(0, 1 - age / 1.4)
            st.wave = age < 1.4 ? 2 : 0 // tummy pat
            st.tongue = age > 1.2 ? 1 : 0
            if (age > 2) done(3)
          }
          break
        }
        case 'nap':
          if (trick.step === 0) {
            goTo(sunSpot(), spec.walk)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            st.trick = null
            st.mode = 'sleep'
            st.until = now + 16
          }
          break
        case 'dance':
          st.target = null
          if (kind === 'dango') {
            // chasing his own tail
            st.spin = age < 3.2 ? age * 9 : 0
            st.excite = 1
            if (age < 3.2 && now > st.hopAt) {
              hop(0.6)
              st.hopAt = now + 0.45
            }
          } else {
            st.spin = age < 3.5 ? age * 7 : 0
            st.squash = Math.sin(age * 16) * 0.06
            st.wave = age < 3.5 ? 1 : 0
          }
          if (age > 3.6) {
            usePet.getState().gain(1, kind)
            done(2)
          }
          break
        case 'gift':
          done(2)
          break
        case 'come':
          if (trick.step === 0) {
            goTo(nearYou(1.2), spec.run, 0.08)
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            st.wave = 1
            st.sitTo = 1
            st.look = cam.pos
            voice(2)
            trick.step = 2
            trick.t0 = now
          } else if (trick.step === 2 && age > 2.2) {
            done(6)
          }
          break
        case 'dig': {
          const d = trick.data as { id: string; x: number; z: number; title: string; at: number } | undefined
          if (!d) {
            done()
            break
          }
          st.glow = 1
          if (trick.step === 0) {
            goTo(openFloor(d.x * 0.8, d.z * 0.8, 0.3), spec.trot)
            st.leanTo = kind === 'dango' ? 0.6 : 0 // nose to the floor
            trick.step = 1
          } else if (trick.step === 1 && !st.target) {
            trick.step = 2
            trick.t0 = now
            st.look = new Vector3(d.x, 0, d.z)
            st.leanTo = 0.8
            sfx.dig()
            speak(`Remember this? "${d.title}", from ${formatDate(d.at)}.`)
          } else if (trick.step === 2) {
            st.dig = 1
            st.squash = Math.abs(Math.sin(age * 10)) * 0.08
            if (age > 1.6) {
              done(3)
              if (useStore.getState().phase === 'idle') inspect(d.id)
            }
          }
          break
        }
      }
    } else if (st.mode === 'busy') {
      done()
    }

    // wander when nothing else is going on
    if (!st.trick && !watching && st.mode === 'idle' && !st.target && now > st.until) {
      st.look = null
      const other = petAt[kind === 'mochi' ? 'dango' : 'mochi']
      const r = Math.random()
      if (r < 0.1) {
        goTo(sunSpot(), spec.walk)
        st.mode = 'walk'
        st.until = -1 // nap on arrival
      } else if (kind === 'dango' && r < 0.25 && other.x < 50) {
        // trot over to say hello to Mochi
        const a = Math.random() * Math.PI * 2
        goTo(openFloor(other.x + Math.cos(a) * 0.6, other.z + Math.sin(a) * 0.6, 0.3), spec.trot)
        st.mode = 'walk'
        st.until = -2 // greet on arrival
      } else {
        for (let i = 0; i < 30; i++) {
          const a = Math.random() * Math.PI * 2
          const d = 0.8 + Math.random() * 1.8
          const x = st.pos.x + Math.cos(a) * d
          const z = st.pos.z + Math.sin(a) * d
          if (Math.hypot(x, z) > 0.8 && walkable(x, z, 0.3)) {
            goTo(new Vector3(x, 0, z), spec.walk * (0.8 + Math.random() * 0.4))
            st.mode = 'walk'
            st.until = 0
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
    let wantTurn = 0
    if (st.target) {
      const dx = st.target.x - st.pos.x
      const dz = st.target.z - st.pos.z
      const dist = Math.hypot(dx, dz)
      if (dist < st.arrive) {
        st.target = null
        if (st.mode === 'walk') {
          if (st.until === -1) {
            st.mode = 'sleep'
            st.until = now + 12 + Math.random() * 8
          } else if (st.until === -2) {
            st.mode = 'idle'
            st.look = petAt.mochi.clone()
            st.excite = 0.8
            st.until = now + 2.5
            sfx.yip(1)
          } else {
            st.mode = 'idle'
            st.until = now + 2 + Math.random() * 5
          }
        }
      } else {
        const dir = steer(st.pos, st.target, kind, tmp.dir)
        wantTurn = wrap(Math.atan2(dir.x, dir.z) - st.heading)
        // ease off for sharp turns and before arriving
        const brake = Math.sqrt(2 * 3.5 * Math.max(0, dist - st.arrive * 0.5))
        const want = Math.min(st.maxSpeed, brake) * MathUtils.clamp(1 - Math.abs(wantTurn) / 1.6, 0, 1)
        st.speed = want > st.speed ? Math.min(want, st.speed + 4.5 * dt) : Math.max(want, st.speed - 7 * dt)
      }
      // stuck behind something: try a different way round
      st.stuckCheck += dt
      if (st.stuckCheck > 0.6) {
        if (st.pos.distanceTo(st.stuckAt) < 0.06) st.stuckT += st.stuckCheck
        else st.stuckT = 0
        st.stuckAt.copy(st.pos)
        st.stuckCheck = 0
        if (st.stuckT > 2.4 && st.target && !(st.trick?.id === 'chase' && st.trick.step === 1)) {
          st.target = null
          if (st.mode === 'walk') st.mode = 'idle'
          st.until = now + 1
        }
      }
    } else {
      st.speed = Math.max(0, st.speed - 7 * dt)
      // face whatever has their attention: the ball, you, the other pet
      const look = st.look ?? (st.mode === 'idle' && !st.trick ? cam.pos : null)
      if (look && st.mode !== 'sleep' && !st.spin) {
        const want = wrap(Math.atan2(look.x - st.pos.x, look.z - st.pos.z) - st.heading)
        if (Math.abs(want) > (kind === 'dango' ? 0.5 : 0.15)) wantTurn = want
      }
    }
    const maxTurn = spec.turn * (st.target ? 1 : 0.45)
    st.turnRate = MathUtils.damp(st.turnRate, MathUtils.clamp(wantTurn * 7, -maxTurn, maxTurn), 12, dt)
    st.heading += st.turnRate * dt
    if (st.speed > 0) {
      const nx = st.pos.x + Math.sin(st.heading) * st.speed * dt
      const nz = st.pos.z + Math.cos(st.heading) * st.speed * dt
      if (walkable(nx, nz, 0.12) || !walkable(st.pos.x, st.pos.z, 0.12)) st.pos.set(nx, 0, nz)
      else if (walkable(nx, st.pos.z, 0.12)) st.pos.x = nx
      else if (walkable(st.pos.x, nz, 0.12)) st.pos.z = nz
      else st.speed *= 0.5
    }
    petAt[kind].copy(st.pos)

    // hops: a real little jump, landing with a squash
    if (st.jumpY > 0) {
      st.jumpV -= G * dt
      st.jumpY += st.jumpV * dt
      if (st.jumpY <= 0) {
        st.jumpY = 0
        st.jumpV = 0
        st.squash = Math.min(st.squash, -0.08)
      }
    }

    // ---------------------------------------------------------------- pose
    const asleep = st.mode === 'sleep'
    if (asleep !== sleeping) setSleeping(asleep)
    st.lean = MathUtils.damp(st.lean, st.leanTo, 8, dt)
    st.sit = MathUtils.damp(st.sit, st.speed > 0.05 ? 0 : st.sitTo, 6, dt)
    st.lie = MathUtils.damp(st.lie, asleep ? 1 : 0, asleep ? 1.5 : 5, dt)
    st.bite = Math.max(0, st.bite - dt * 4)
    if (!st.trick || (st.trick.id !== 'pet' && st.trick.id !== 'feed')) st.happy = MathUtils.damp(st.happy, 0, 3, dt)
    if (!st.trick || st.trick.id !== 'chase') st.tongue = MathUtils.damp(st.tongue, st.speed > 1 || st.excite > 0.6 ? 1 : 0, 3, dt)
    if (!st.trick && !watching) st.squash = MathUtils.damp(st.squash, 0, 8, dt)

    // the walk: cadence rises with speed; stride is chosen so a planted foot doesn't slide
    const vL = Math.max(st.speed, Math.abs(st.turnRate) * 0.06) / SCALE
    const cadence = kind === 'mochi' ? 2.3 + 1.7 * vL : 1.9 + 1.5 * vL
    if (vL > 0.004) st.gait = (st.gait + cadence * dt) % 1
    const moving = vL > 0.02
    const ampK = MathUtils.clamp(vL / 0.05, 0, 1)

    g.position.set(st.pos.x, st.jumpY, st.pos.z)
    g.rotation.y = st.heading + st.spin

    const breathe = Math.sin(t * (asleep ? 1.6 : 2.6)) * (asleep ? 0.03 : 0.015)
    if (kind === 'mochi') poseMochi(dt, t, vL, cadence, moving, ampK, breathe, asleep)
    else poseDango(dt, t, vL, cadence, moving, ampK, breathe, asleep)

    // blink, or keep the eyes shut while asleep; happy eyes squeeze to smiles
    st.blinkT -= dt
    if (t > st.blinkAt) {
      st.blinkT = 0.13
      st.blinkAt = t + 2 + Math.random() * 4
    }
    const lid = asleep ? 0.08 : st.blinkT > 0 ? 0.12 : 1 - st.happy * 0.7
    parts.eyes.forEach((e) => e && (e.scale.y = MathUtils.damp(e.scale.y, lid, 30, dt)))

    // contact shadow: shrinks and fades as they leave the floor
    const sh = shadow.current
    if (sh) {
      const up = Math.min(1, st.jumpY * 5)
      const k = 1 - up * 0.35
      sh.position.set(st.pos.x, 0.018, st.pos.z)
      sh.rotation.z = st.heading
      const lieK = 1 + st.lie * 0.15
      sh.scale.set(spec.shadow[0] * k * lieK, spec.shadow[1] * k * lieK, 1)
      ;(sh.material as MeshBasicMaterial).opacity = 1 - up * 0.5
    }

    // the ball in their mouth
    if (toy.mode === 'carried' && toy.by === kind) {
      mouthAt(toy.pos)
    }

    // the treat: flying from your hand, then bitten down to nothing
    const tr = treat.current
    if (tr) {
      tr.visible = st.treatT >= 0
      if (st.treatT >= 0) {
        st.treatT = Math.min(1.4, st.treatT + dt / 0.6)
        const k = Math.min(1, st.treatT)
        tr.position.lerpVectors(st.treatFrom, st.treatAt, k)
        tr.position.y = MathUtils.lerp(st.treatFrom.y, 0.014, k) + Math.sin(k * Math.PI) * 0.45
        // a little bounce after landing
        if (st.treatT > 1) tr.position.y = 0.014 + Math.abs(Math.sin((st.treatT - 1) * Math.PI * 2.5)) * 0.04 * (1.4 - st.treatT)
        tr.rotation.set(k < 1 ? k * 9 : 0, k * 3, 0)
        const sz = MathUtils.damp(tr.scale.x, st.treatSize, 18, dt)
        tr.scale.set(sz, Math.max(sz, 0.5), sz)
      }
    }
    const cm = crumbs.current
    if (cm) {
      for (let i = 0; i < CRUMBS; i++) {
        const life = st.crumbLife[i]
        const p = st.crumbP[i]
        if (life > 0) {
          const v = st.crumbV[i]
          v.y -= G * dt
          p.addScaledVector(v, dt)
          if (p.y < 0.008) {
            p.y = 0.008
            v.set(v.x * 0.3, Math.abs(v.y) * 0.2, v.z * 0.3)
          }
          st.crumbLife[i] = Math.max(0, life - dt * 0.6)
        }
        tmp.dummy.position.copy(p)
        tmp.dummy.rotation.set(i, i * 2, 0)
        tmp.dummy.scale.setScalar(life > 0 ? Math.min(1, life * 3) : 0)
        tmp.dummy.updateMatrix()
        cm.setMatrixAt(i, tmp.dummy.matrix)
      }
      cm.instanceMatrix.needsUpdate = true
    }

    if (kind === 'mochi' && parts.tailMat)
      parts.tailMat.emissiveIntensity = MathUtils.damp(parts.tailMat.emissiveIntensity, st.glow ? 3 + Math.sin(t * 9) : 0.35, 6, dt)
  })

  // -------------------------------------------------------------- Mochi: a round biped
  function poseMochi(dt: number, t: number, vL: number, cadence: number, moving: boolean, ampK: number, breathe: number, asleep: boolean) {
    const st = s.current
    const A = vL / (4 * cadence) // stride half-length, model units
    const lift = Math.min(0.035, A * 0.9 + 0.004) * ampK
    parts.feet.forEach((f, i) => {
      if (!f) return
      const u = (st.gait + i * 0.5) % 1
      let z: number
      let y = 0
      if (u < 0.5) z = A * (1 - 4 * u)
      else {
        const k = smooth((u - 0.5) * 2)
        z = -A + 2 * A * k
        y = lift * Math.sin(Math.PI * (u - 0.5) * 2)
      }
      const b = parts.feetAt[i]
      f.position.set(b.x, b.y + y, b.z + z)
      f.rotation.x = MathUtils.damp(f.rotation.x, u >= 0.5 ? -y * 8 : 0, 20, dt)
    })
    const sq = st.squash + breathe + (asleep ? -0.08 : 0) - st.bite * 0.06
    if (parts.body) {
      const u = st.gait
      // weight shifts over the planted foot; the body rides lowest as each foot lands
      const bob = Math.abs(Math.sin(2 * Math.PI * u)) * A * 0.45 * ampK
      parts.body.position.set(parts.bodyAt.x, parts.bodyAt.y + bob - st.lean * 0.02, parts.bodyAt.z)
      parts.body.scale.set(1 - sq * 0.5 + st.happy * 0.02, 1 + sq, 1 - sq * 0.5)
      parts.body.rotation.z = moving ? Math.sin(2 * Math.PI * u) * 0.1 * ampK : asleep ? 0.18 : Math.sin(t * 0.7) * 0.03
      parts.body.rotation.x = MathUtils.damp(parts.body.rotation.x, Math.min(0.18, vL * 0.14) + st.lean * 0.42 + st.bite * 0.12, 10, dt)
    }
    const carrying = toy.mode === 'carried' && toy.by === kind
    parts.arms.forEach((a, i) => {
      if (!a) return
      // arm_r (+x) raises with +z, arm_l with -z
      const sign = i === 0 ? -1 : 1
      let zTarget = 0
      let xTarget = moving ? Math.sin(2 * Math.PI * (st.gait + i * 0.5)) * 0.5 * ampK : 0
      const waving = st.wave === 1 || (usePet.getState().menu === kind && !asleep)
      if (st.wave === 2) {
        zTarget = 0.5 + Math.abs(Math.sin(t * 9 + i * 1.6)) * 0.35 // patting a full tummy
        xTarget = -0.6
      } else if (carrying) {
        zTarget = 0.35
        xTarget = -1.1 // hugging the ball
      } else if (waving && (i === 1 || st.spin)) zTarget = 1.55 + Math.sin(t * 12) * 0.35
      else if (st.excite > 0.5) zTarget = 0.9 + Math.sin(t * 14 + i) * 0.4
      a.rotation.z = MathUtils.damp(a.rotation.z, sign * zTarget, 10, dt)
      a.rotation.x = MathUtils.damp(a.rotation.x, xTarget, 10, dt)
    })
    if (parts.sprout) parts.sprout.rotation.z = Math.sin(t * 2.2) * 0.15 + (moving ? Math.sin(2 * Math.PI * st.gait) * 0.25 : 0)
    if (parts.tail) parts.tail.rotation.y = Math.sin(t * (st.glow || st.excite > 0.5 ? 14 : 4)) * 0.35
  }

  // -------------------------------------------------------------- Dango: a trotting pup
  function poseDango(dt: number, t: number, vL: number, cadence: number, moving: boolean, ampK: number, breathe: number, asleep: boolean) {
    const st = s.current
    const L = 0.15 // hip to paw
    const theta = Math.asin(MathUtils.clamp(vL / (4 * cadence * L), 0, 0.85))
    const lift = Math.min(0.045, theta * 0.08 + 0.006) * ampK
    // trot: diagonal pairs move together
    const PHASE = [0, 0.5, 0.5, 0] // fl, fr, bl, br
    const lie = st.lie
    const sit = st.sit * (1 - lie)
    parts.legs.forEach((leg, i) => {
      if (!leg) return
      const u = (st.gait + PHASE[i]) % 1
      let a: number
      let y = 0
      if (u < 0.5) {
        a = theta * (4 * u - 1) // paw sweeps from front to back while planted
        y = -L * (1 - Math.cos(a)) // and the hip dips so it stays on the floor
      } else {
        const k = smooth((u - 0.5) * 2)
        a = theta * (1 - 2 * k)
        y = lift * Math.sin(Math.PI * (u - 0.5) * 2)
      }
      const front = i < 2
      // digging: front paws scrabble; a happy back leg kicks while you scratch
      if (st.dig && front) a = -0.5 + Math.sin(t * 22 + i * Math.PI) * 0.6
      if (st.kick && i === 3) a = 0.3 + Math.sin(t * 30) * 0.35
      // poses: sitting folds the back legs forward; lying stretches front paws out and tucks the back ones
      const sitA = front ? 0.12 : -1.15
      const lieA = front ? -1.35 : 1.3
      a = MathUtils.lerp(MathUtils.lerp(a, sitA, sit), lieA, lie)
      y = MathUtils.lerp(MathUtils.lerp(y, front ? 0 : -0.055, sit), -0.1, lie)
      const b = parts.legsAt[i]
      leg.rotation.x = MathUtils.damp(leg.rotation.x, a, 24, dt)
      leg.position.set(b.x, b.y + y, b.z)
    })
    const u = st.gait
    if (parts.body) {
      const bob = (Math.abs(Math.sin(2 * Math.PI * u)) - 1) * (0.004 + theta * 0.02) * ampK
      parts.body.position.set(parts.bodyAt.x, parts.bodyAt.y + bob + breathe * 0.3 - lie * 0.075 - sit * 0.03 - st.bite * 0.006, parts.bodyAt.z)
      const pitch = Math.sin(4 * Math.PI * u) * 0.03 * ampK - sit * 0.42 + st.lean * 0.12
      parts.body.rotation.x = MathUtils.damp(parts.body.rotation.x, pitch, 14, dt)
      parts.body.rotation.z = moving ? Math.sin(2 * Math.PI * u) * 0.035 * ampK : 0
      const sq = st.squash * 0.6 + breathe * 0.6
      parts.body.scale.set(1 - sq * 0.4, 1 + sq, 1)
    }
    if (parts.head) {
      // look at what they're interested in, within the neck's reach (the body turns for the rest)
      const look = st.look ?? (st.mode === 'idle' && !st.trick ? cam.pos : null)
      let yaw = 0
      let tilt = 0
      if (look && !asleep) {
        yaw = MathUtils.clamp(wrap(Math.atan2(look.x - st.pos.x, look.z - st.pos.z) - st.heading), -0.7, 0.7)
        tilt = st.excite > 0.5 ? Math.sin(t * 1.3) * 0.25 : 0
      }
      parts.head.rotation.y = MathUtils.damp(parts.head.rotation.y, yaw, 6, dt)
      parts.head.rotation.z = MathUtils.damp(parts.head.rotation.z, tilt, 4, dt)
      // nose down to eat, sniff and rest; held level against the body's bob and sitting tilt
      const nod = st.lean * 0.62 + st.bite * 0.22 + lie * 0.3 + sit * 0.42 - Math.sin(4 * Math.PI * u) * 0.03 * ampK
      parts.head.rotation.x = MathUtils.damp(parts.head.rotation.x, nod, 12, dt)
    }
    // floppy ears on a spring: they swing with the bob, lift when excited, droop when asleep
    parts.ears.forEach((e, i) => {
      if (!e) return
      const sign = i === 0 ? -1 : 1
      const bodyY = parts.body?.position.y ?? 0
      const accel = (bodyY - st.lastBob) / Math.max(dt, 1e-3)
      const rest = sign * (st.excite * 0.55 - lie * 0.2 + (moving ? 0.15 * ampK : 0))
      st.earVel[i] += ((rest - st.earAng[i]) * 90 - st.earVel[i] * 9 + sign * accel * 6) * dt
      st.earAng[i] += st.earVel[i] * dt
      e.rotation.z = st.earAng[i]
      e.rotation.x = MathUtils.damp(e.rotation.x, moving ? -0.25 * ampK : 0, 6, dt) // streaming back as he runs
    })
    st.lastBob = parts.body?.position.y ?? 0
    if (parts.tail) {
      const fast = st.excite > 0.5 || st.happy > 0.5 || st.sit > 0.5
      const amp = asleep ? 0.06 : fast ? 0.7 : 0.35
      parts.tail.rotation.y = Math.sin(t * (asleep ? 1.5 : fast ? 19 : 7)) * amp
      parts.tail.rotation.x = MathUtils.damp(parts.tail.rotation.x, lie * 0.9 + sit * 0.4, 5, dt)
    }
    if (parts.tongue) {
      const show = asleep ? 0 : st.tongue
      const pant = show > 0.1 ? 0.85 + Math.sin(t * 15) * 0.15 : 1
      parts.tongue.scale.set(1, Math.max(0.001, show * pant), 1)
    }
  }

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6 || useStore.getState().phase !== 'idle' || toy.mode === 'held') return
    const st = s.current
    if (st.mode === 'sleep') {
      st.mode = 'idle'
      st.until = performance.now() / 1000 + 3
      speak(pick(lines.wake))
    } else speak(pick(lines.hello))
    voice(kind === 'dango' ? 2 : 1)
    st.target = null
    if (st.mode === 'walk') st.mode = 'idle'
    usePet.getState().setMenu(kind)
  }

  const shadowMat = useMemo(() => new MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), [map])

  return (
    <>
      <group
        ref={group}
        scale={SCALE * (hover ? 1.04 : 1)}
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
        {/* a bigger, invisible target so they're easy to click */}
        <mesh position={[0, kind === 'mochi' ? 0.2 : 0.25, kind === 'mochi' ? 0 : 0.04]} visible={false}>
          <sphereGeometry args={[kind === 'mochi' ? 0.24 : 0.27, 10, 8]} />
        </mesh>
        {bubble && (
          <Html position={[0, spec.top, 0]} center zIndexRange={[20, 0]} className="mochi-say-wrap">
            <p className="mochi-say">{bubble}</p>
          </Html>
        )}
        {sleeping && (
          <Html position={[0.18, spec.top, 0]} center zIndexRange={[20, 0]}>
            <span className="mochi-zzz" aria-hidden>
              z<span>z</span>
              <span>z</span>
            </span>
          </Html>
        )}
        {hearts > 0 && (
          <Html position={[0, spec.top, 0]} center zIndexRange={[20, 0]} key={hearts}>
            <span className="mochi-hearts" aria-hidden>
              <i />
              <i />
              <i />
            </span>
          </Html>
        )}
      </group>

      <mesh ref={shadow} rotation-x={-Math.PI / 2} material={shadowMat} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
      </mesh>

      {/* a chocolate-chip cookie */}
      <group ref={treat} visible={false}>
        <mesh castShadow>
          <cylinderGeometry args={[0.05, 0.052, 0.022, 24]} />
          <meshStandardMaterial color="#dca468" roughness={0.85} />
        </mesh>
        <mesh scale={[1.08, 1.25, 1.08]} material={ink}>
          <cylinderGeometry args={[0.05, 0.052, 0.022, 20]} />
        </mesh>
        {[
          [0.018, 0.01],
          [-0.02, 0.016],
          [0.004, -0.022],
          [-0.024, -0.012],
          [0.026, -0.016],
        ].map(([x, z], i) => (
          <mesh key={i} position={[x, 0.011, z]}>
            <sphereGeometry args={[0.007, 8, 6]} />
            <meshStandardMaterial color="#5a3424" roughness={0.6} />
          </mesh>
        ))}
      </group>
      <instancedMesh ref={crumbs} args={[undefined, undefined, CRUMBS]} frustumCulled={false}>
        <boxGeometry args={[0.012, 0.008, 0.01]} />
        <meshStandardMaterial color="#c98c50" roughness={0.9} />
      </instancedMesh>
    </>
  )
}

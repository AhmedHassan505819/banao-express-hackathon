import { useFrame } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { ambient } from '../ambient'
import { cam } from '../cam'
import { WIN_X, onWall, type Vec3 } from '../rooms'
import { useLayout } from '../store'
import { audio, burst, noiseBuffer, rand, tone, useSound, type Graph } from './engine'
import { sfx } from './sfx'

/**
 * The sound of the room you're in, kept in step with what you see: the breeze rises with the gusts
 * that move the curtains, birds outside chirp from the window's side, the robin sings while it sits
 * on the sill, a fireplace crackles and a wall clock ticks, each panned to where it is as you turn.
 */

/** -1 (left) .. 1 (right) and how much you face it (1 = straight ahead), for a point in the room. */
function where(x: number, z: number) {
  const dx = x - cam.pos.x
  const dz = z - cam.pos.z
  const len = Math.hypot(dx, dz) || 1
  const rx = Math.cos(cam.yaw)
  const rz = -Math.sin(cam.yaw)
  const fx = -Math.sin(cam.yaw)
  const fz = -Math.cos(cam.yaw)
  return { pan: ((dx * rx + dz * rz) / len) * 0.85, facing: (dx * fx + dz * fz) / len, dist: len }
}

interface Loop {
  src: AudioBufferSourceNode
  filter: BiquadFilterNode
  gain: GainNode
  pan: StereoPannerNode
}

function loop(g: Graph, kind: 'white' | 'pink' | 'brown', type: BiquadFilterType, freq: number, q = 0.7): Loop {
  const src = g.ctx.createBufferSource()
  src.buffer = noiseBuffer(g.ctx, kind, 4)
  src.loop = true
  const filter = g.ctx.createBiquadFilter()
  filter.type = type
  filter.frequency.value = freq
  filter.Q.value = q
  const gain = g.ctx.createGain()
  gain.gain.value = 0
  const pan = g.ctx.createStereoPanner()
  src.connect(filter)
  filter.connect(gain)
  gain.connect(pan)
  pan.connect(g.ambience)
  src.start(0, Math.random() * 3)
  return { src, filter, gain, pan }
}

export function Soundscape({ live }: { live: boolean }) {
  const layout = useLayout()
  const loops = useRef<{ room: Loop; breeze: Loop; fire: Loop } | null>(null)
  const state = useRef({ crackle: 0, tick: 0, tock: false, chirp: 0, outside: rand(4, 9), robin: null as number | null, left: false, birds: 0 })

  // what in this room makes a sound, and where
  const fire = layout?.decor.find((d) => d.model === 'fireplace')
  const clock = layout?.decor.find((d) => d.model === 'wall_clock')
  const win = layout ? onWall(layout.window, WIN_X) : ([0, 0, -4] as Vec3)

  useEffect(
    () => () => {
      const l = loops.current
      if (!l) return
      for (const x of Object.values(l)) x.src.stop()
      loops.current = null
    },
    [],
  )

  useFrame((_, dt) => {
    const g = audio()
    if (!g || g.ctx.state !== 'running') return
    if (!loops.current)
      loops.current = {
        room: loop(g, 'brown', 'lowpass', 260),
        breeze: loop(g, 'pink', 'bandpass', 700, 0.6),
        fire: loop(g, 'brown', 'lowpass', 320),
      }
    const l = loops.current
    const t = g.ctx.currentTime
    const on = live && useSound.getState().sfx
    const k = 0.15

    // a whisper of room tone so silence never feels dead
    l.room.gain.gain.setTargetAtTime(on ? 0.05 : 0, t, 0.5)

    // breeze through the window: louder and brighter in a gust, from the window's side
    const w = where(win[0], win[2])
    const b = ambient.breeze
    l.breeze.gain.gain.setTargetAtTime(on ? 0.025 + 0.16 * b * b : 0, t, k * 2)
    l.breeze.filter.frequency.setTargetAtTime(450 + 900 * b, t, k * 2)
    l.breeze.pan.pan.setTargetAtTime(w.pan * 0.7, t, k)

    // fireplace: a low roar with crackles
    const s = state.current
    if (fire && on) {
      const f = where(fire.pos[0], fire.pos[2])
      const near = 0.75 + 0.25 * Math.max(0, f.facing)
      l.fire.gain.gain.setTargetAtTime(0.16 * near, t, 0.3)
      l.fire.pan.pan.setTargetAtTime(f.pan, t, k)
      s.crackle -= dt
      if (s.crackle <= 0) {
        s.crackle = Math.random() < 0.15 ? rand(0.02, 0.06) : rand(0.08, 0.45)
        const pop = Math.random() < 0.12
        burst(g, { filter: 'highpass', freq: pop ? 1200 : rand(2000, 5000), at: t, decay: pop ? 0.05 : rand(0.006, 0.02), gain: (pop ? 0.16 : rand(0.03, 0.09)) * near, pan: f.pan + rand(-0.1, 0.1), bus: g.ambience })
      }
    } else l.fire.gain.gain.setTargetAtTime(0, t, 0.3)

    // wall clock: tick... tock, very soft
    if (clock && on) {
      const now = Date.now() / 1000
      if (Math.floor(now) !== s.tick) {
        s.tick = Math.floor(now)
        s.tock = !s.tock
        const c = where(clock.pos[0], clock.pos[2])
        tone(g, { f0: s.tock ? 2900 : 3300, at: t, decay: 0.02, gain: 0.03, pan: c.pan, bus: g.ambience })
        burst(g, { freq: s.tock ? 3800 : 4600, q: 6, at: t, decay: 0.012, gain: 0.03, pan: c.pan, bus: g.ambience })
      }
    }

    if (!on) return

    // birds outside: now and then a distant call, and a few more when a flock flies past
    s.outside -= dt
    if (s.outside <= 0) {
      s.outside = rand(5, 14)
      sfx.chirp(w.pan, true)
    }
    if (ambient.birds.length > s.birds) sfx.chirp(w.pan * 0.8, true)
    s.birds = ambient.birds.length

    // the robin on the sill: wings as it lands and leaves, songs while it sits
    const m = ambient.magpie
    if (m && s.robin !== m.since) {
      s.robin = m.since
      s.left = false
      sfx.flutter(w.pan)
      s.chirp = 1.6
    }
    if (m && m.leaving !== null && !s.left) {
      s.left = true
      sfx.flutter(w.pan)
    } else if (m && m.leaving === null) {
      s.chirp -= dt
      if (s.chirp <= 0) {
        sfx.chirp(w.pan)
        s.chirp = rand(2.2, 5)
      }
    }
  })

  return null
}

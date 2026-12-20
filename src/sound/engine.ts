import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Every sound in the house is synthesised here with Web Audio: no audio files to download.
 * Three channels (effects, ambience, music) meet in a master with a gentle limiter, and a shared
 * reverb gives everything the same small-wooden-room space.
 *
 * Browsers only allow audio after a click or key press, so the context starts on the first one.
 */

interface SoundSettings {
  sfx: boolean
  music: boolean
  setSfx: (on: boolean) => void
  setMusic: (on: boolean) => void
}

export const useSound = create<SoundSettings>()(
  persist(
    (set) => ({
      sfx: true,
      music: true,
      setSfx: (sfx) => set({ sfx }),
      setMusic: (music) => set({ music }),
    }),
    { name: 'memory-house-sound' },
  ),
)

export interface Graph {
  ctx: AudioContext
  master: GainNode
  sfx: GainNode
  ambience: GainNode
  music: GainNode
  reverb: GainNode // send: anything connected here gets the room's reverb
}

let graph: Graph | null = null
const ready: ((g: Graph) => void)[] = []

const LEVELS = { sfx: 0.9, ambience: 0.55, music: 0.32 }

/** The audio graph, or null until the visitor has interacted with the page. */
export const audio = () => graph

/** Run `fn` once audio is available (now, if it already is). */
export function whenReady(fn: (g: Graph) => void) {
  if (graph) fn(graph)
  else ready.push(fn)
}

function build(): Graph | null {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  const ctx = new AC({ latencyHint: 'interactive' })

  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -10
  limiter.knee.value = 8
  limiter.ratio.value = 6
  limiter.attack.value = 0.004
  limiter.release.value = 0.2
  limiter.connect(ctx.destination)

  const master = ctx.createGain()
  master.gain.value = 0.9
  master.connect(limiter)

  const bus = (level: number) => {
    const g = ctx.createGain()
    g.gain.value = level
    g.connect(master)
    return g
  }
  const s = useSound.getState()
  const sfx = bus(s.sfx ? LEVELS.sfx : 0)
  const ambience = bus(s.sfx ? LEVELS.ambience : 0)
  const music = bus(s.music ? LEVELS.music : 0)

  // a short, warm reverb made from decaying filtered noise
  const conv = ctx.createConvolver()
  conv.buffer = impulse(ctx, 2.2, 2.6)
  const wet = ctx.createGain()
  wet.gain.value = 0.32
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 5200
  const reverb = ctx.createGain()
  reverb.connect(conv)
  conv.connect(tone)
  tone.connect(wet)
  wet.connect(master)

  return { ctx, master, sfx, ambience, music, reverb }
}

function impulse(ctx: AudioContext, seconds: number, decay: number) {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    let last = 0
    for (let i = 0; i < len; i++) {
      // slightly smoothed noise: darker, more like wood and fabric than a tiled hall
      last = last * 0.55 + (Math.random() * 2 - 1) * 0.45
      d[i] = last * Math.pow(1 - i / len, decay)
    }
  }
  return buf
}

/** Start audio on the first gesture. Call once at startup. */
export function initAudio() {
  const start = () => {
    if (!graph) {
      graph = build()
      if (!graph) return
      ready.splice(0).forEach((fn) => fn(graph!))
    }
    if (graph.ctx.state === 'suspended') void graph.ctx.resume()
  }
  for (const ev of ['pointerdown', 'keydown', 'touchend'] as const) window.addEventListener(ev, start, { capture: true, passive: true })

  // quiet in a background tab, back when you return
  document.addEventListener('visibilitychange', () => {
    if (!graph) return
    if (document.hidden) void graph.ctx.suspend()
    else void graph.ctx.resume()
  })

  // follow the on/off switches with a short fade
  useSound.subscribe((s) => {
    if (!graph) return
    const t = graph.ctx.currentTime
    graph.sfx.gain.setTargetAtTime(s.sfx ? LEVELS.sfx : 0, t, 0.08)
    graph.ambience.gain.setTargetAtTime(s.sfx ? LEVELS.ambience : 0, t, 0.25)
    graph.music.gain.setTargetAtTime(s.music ? LEVELS.music : 0, t, 0.6)
  })
}

// ------------------------------------------------------------------ building blocks

const noiseCache = new Map<string, AudioBuffer>()

/** A few seconds of looping noise: white (hiss), pink (breeze) or brown (rumble). */
export function noiseBuffer(ctx: AudioContext, kind: 'white' | 'pink' | 'brown' = 'white', seconds = 2) {
  const key = `${kind}${seconds}`
  const hit = noiseCache.get(key)
  if (hit) return hit
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1
    if (kind === 'white') d[i] = w
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179
      b1 = 0.99332 * b1 + w * 0.0750759
      b2 = 0.969 * b2 + w * 0.153852
      b3 = 0.8665 * b3 + w * 0.3104856
      b4 = 0.55 * b4 + w * 0.5329522
      b5 = -0.7616 * b5 - w * 0.016898
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
      b6 = w * 0.115926
    } else {
      last = (last + 0.02 * w) / 1.02
      d[i] = last * 3.5
    }
  }
  noiseCache.set(key, buf)
  return buf
}

export interface Voice {
  out: AudioNode
  at: number
}

/**
 * Where a sound goes: the effects channel (or another), optionally panned left/right and with
 * some of it sent to the reverb.
 */
export function route(g: Graph, node: AudioNode, opts: { pan?: number; wet?: number; bus?: AudioNode } = {}) {
  let out: AudioNode = node
  if (opts.pan) {
    const p = g.ctx.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, opts.pan))
    out.connect(p)
    out = p
  }
  out.connect(opts.bus ?? g.sfx)
  if (opts.wet) {
    const send = g.ctx.createGain()
    send.gain.value = opts.wet
    out.connect(send)
    send.connect(g.reverb)
  }
}

/** An envelope: quick rise to `peak`, exponential fall to silence over `decay` seconds. */
export function env(g: Graph, at: number, attack: number, decay: number, peak: number) {
  const a = g.ctx.createGain()
  a.gain.setValueAtTime(0.0001, at)
  a.gain.linearRampToValueAtTime(peak, at + attack)
  a.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  return a
}

/** A pitched note that glides from `f0` to `f1`. */
export function tone(
  g: Graph,
  o: { f0: number; f1?: number; type?: OscillatorType; at?: number; attack?: number; decay: number; gain: number; glide?: number; pan?: number; wet?: number; bus?: AudioNode; vibrato?: number },
) {
  const at = o.at ?? g.ctx.currentTime
  const osc = g.ctx.createOscillator()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f0, at)
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, at + (o.glide ?? o.decay))
  if (o.vibrato) {
    const lfo = g.ctx.createOscillator()
    const depth = g.ctx.createGain()
    lfo.frequency.value = 22 + Math.random() * 10
    depth.gain.value = o.vibrato
    lfo.connect(depth)
    depth.connect(osc.frequency)
    lfo.start(at)
    lfo.stop(at + (o.attack ?? 0.005) + o.decay + 0.05)
  }
  const e = env(g, at, o.attack ?? 0.005, o.decay, o.gain)
  osc.connect(e)
  route(g, e, o)
  osc.start(at)
  osc.stop(at + (o.attack ?? 0.005) + o.decay + 0.05)
}

/** A burst of filtered noise (taps, thuds, rustles, whooshes). */
export function burst(
  g: Graph,
  o: {
    kind?: 'white' | 'pink' | 'brown'
    filter?: BiquadFilterType
    freq: number
    freq1?: number
    q?: number
    at?: number
    attack?: number
    decay: number
    gain: number
    pan?: number
    wet?: number
    bus?: AudioNode
    flutter?: number // amplitude wobble, Hz (paper, wings)
  },
) {
  const at = o.at ?? g.ctx.currentTime
  const src = g.ctx.createBufferSource()
  src.buffer = noiseBuffer(g.ctx, o.kind ?? 'white')
  src.loop = true
  const f = g.ctx.createBiquadFilter()
  f.type = o.filter ?? 'bandpass'
  f.frequency.setValueAtTime(o.freq, at)
  if (o.freq1) f.frequency.exponentialRampToValueAtTime(o.freq1, at + (o.attack ?? 0.005) + o.decay)
  f.Q.value = o.q ?? 1
  const e = env(g, at, o.attack ?? 0.005, o.decay, o.gain)
  src.connect(f)
  f.connect(e)
  let out: AudioNode = e
  if (o.flutter) {
    const am = g.ctx.createGain()
    am.gain.value = 0.5
    const lfo = g.ctx.createOscillator()
    lfo.frequency.value = o.flutter
    const depth = g.ctx.createGain()
    depth.gain.value = 0.5
    lfo.connect(depth)
    depth.connect(am.gain)
    lfo.start(at)
    lfo.stop(at + (o.attack ?? 0.005) + o.decay + 0.05)
    e.connect(am)
    out = am
  }
  route(g, out, o)
  src.start(at, Math.random() * 1.5)
  src.stop(at + (o.attack ?? 0.005) + o.decay + 0.05)
}

/** A struck bell or music-box tine: a few partials, each fading at its own pace. */
export function bell(g: Graph, o: { f: number; at?: number; gain: number; decay?: number; pan?: number; wet?: number; bus?: AudioNode; bright?: number }) {
  const at = o.at ?? g.ctx.currentTime
  const decay = o.decay ?? 1.6
  const bright = o.bright ?? 1
  const partials: [number, number, number][] = [
    [1, 1, 1],
    [2, 0.28 * bright, 0.55],
    [3.01, 0.09 * bright, 0.35],
    [4.2, 0.05 * bright, 0.22],
  ]
  for (const [ratio, amp, life] of partials) tone(g, { f0: o.f * ratio, at, attack: 0.002, decay: decay * life, gain: o.gain * amp, pan: o.pan, wet: o.wet, bus: o.bus })
}

/** Random in [a, b). */
export const rand = (a: number, b: number) => a + Math.random() * (b - a)

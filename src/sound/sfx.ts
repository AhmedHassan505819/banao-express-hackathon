import { audio, bell, burst, rand, tone, useSound, type Graph } from './engine'

/**
 * The house's sound effects. Each is a tiny recipe of tones and noise; small random changes on every
 * play keep repeated sounds from feeling mechanical.
 */

const play = (fn: (g: Graph, t: number) => void) => {
  const g = audio()
  if (!g || !useSound.getState().sfx || g.ctx.state !== 'running') return
  fn(g, g.ctx.currentTime + 0.005)
}

// a pentatonic scale around A5 for chimes and Mochi's voice
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]
const note = (base: number, step: number) => base * Math.pow(2, PENTA[step % PENTA.length] / 12 + Math.floor(step / PENTA.length))

export const sfx = {
  /** A soft wooden tick for buttons. */
  click: () =>
    play((g, t) => {
      tone(g, { f0: rand(1500, 1700), f1: 900, at: t, decay: 0.045, gain: 0.07 })
      burst(g, { freq: 3200, q: 2, at: t, decay: 0.02, gain: 0.05 })
    }),

  /** A little rising pop when a menu or panel opens. */
  pop: () =>
    play((g, t) => {
      tone(g, { f0: 380, f1: 900, glide: 0.07, at: t, decay: 0.12, gain: 0.1, wet: 0.15 })
    }),

  /** The reverse, for closing. */
  unpop: () =>
    play((g, t) => {
      tone(g, { f0: 820, f1: 360, glide: 0.08, at: t, decay: 0.11, gain: 0.07 })
    }),

  /** Lifting a memory off its spot: a cloth-y whoop up. */
  pickUp: () =>
    play((g, t) => {
      burst(g, { kind: 'pink', freq: 500, freq1: 2400, q: 1.2, at: t, attack: 0.04, decay: 0.2, gain: 0.22 })
      tone(g, { f0: 330, f1: 660, at: t, attack: 0.02, decay: 0.18, gain: 0.08, wet: 0.2 })
    }),

  /** Setting it down: a soft wooden knock. */
  place: () =>
    play((g, t) => {
      tone(g, { f0: rand(170, 200), f1: 90, at: t, decay: 0.16, gain: 0.17 })
      burst(g, { kind: 'brown', filter: 'lowpass', freq: 900, at: t, decay: 0.09, gain: 0.2, wet: 0.25 })
      tone(g, { f0: 520, at: t, decay: 0.05, gain: 0.05 })
    }),

  /** Door: the latch, a creak as it swings, then a few soft steps through it. */
  door: () =>
    play((g, t) => {
      // latch
      burst(g, { freq: 2600, q: 4, at: t, decay: 0.03, gain: 0.25 })
      tone(g, { f0: 1200, f1: 700, at: t, decay: 0.05, gain: 0.08 })
      // creak: a scratchy, wobbling saw through a narrow filter
      const ctx = g.ctx
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(rand(70, 85), t + 0.12)
      osc.frequency.linearRampToValueAtTime(rand(110, 130), t + 0.5)
      osc.frequency.linearRampToValueAtTime(rand(85, 95), t + 0.9)
      const wob = ctx.createOscillator()
      wob.frequency.value = 9
      const wobDepth = ctx.createGain()
      wobDepth.gain.value = 14
      wob.connect(wobDepth)
      wobDepth.connect(osc.frequency)
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 1300
      bp.Q.value = 9
      const e = ctx.createGain()
      e.gain.setValueAtTime(0.0001, t + 0.12)
      e.gain.linearRampToValueAtTime(0.16, t + 0.3)
      e.gain.linearRampToValueAtTime(0.1, t + 0.7)
      e.gain.exponentialRampToValueAtTime(0.0001, t + 1.0)
      osc.connect(bp)
      bp.connect(e)
      e.connect(g.sfx)
      const send = ctx.createGain()
      send.gain.value = 0.3
      e.connect(send)
      send.connect(g.reverb)
      for (const n of [osc, wob]) {
        n.start(t + 0.12)
        n.stop(t + 1.05)
      }
      // footsteps on the floorboards
      for (let i = 0; i < 3; i++) {
        const at = t + 0.75 + i * 0.36 + rand(-0.02, 0.02)
        burst(g, { kind: 'brown', filter: 'lowpass', freq: 520, at, decay: 0.12, gain: 0.32 - i * 0.05, pan: i % 2 ? 0.15 : -0.15 })
        tone(g, { f0: rand(95, 110), f1: 60, at, decay: 0.1, gain: 0.14 - i * 0.02 })
      }
    }),

  /** The air of stepping into a new room. */
  whoosh: () =>
    play((g, t) => {
      burst(g, { kind: 'pink', freq: 300, freq1: 1800, q: 0.8, at: t, attack: 0.25, decay: 0.45, gain: 0.32, wet: 0.4 })
    }),

  /** Opening a box or tin: card scraping up, then the rustle of what's inside. */
  lid: () =>
    play((g, t) => {
      burst(g, { freq: 700, freq1: 1400, q: 2, at: t, attack: 0.05, decay: 0.22, gain: 0.2 })
      tone(g, { f0: 140, f1: 90, at: t + 0.02, decay: 0.12, gain: 0.12 })
      burst(g, { freq: 4200, q: 0.8, at: t + 0.18, attack: 0.03, decay: 0.35, gain: 0.08, flutter: 17 })
    }),

  /** A page turning in the diary. */
  page: () =>
    play((g, t) => {
      burst(g, { freq: 1800, freq1: 5200, q: 0.7, at: t, attack: 0.05, decay: 0.22, gain: 0.14, flutter: 26 })
      burst(g, { filter: 'highpass', freq: 3000, at: t + 0.24, decay: 0.05, gain: 0.08 })
    }),

  /** Lifting a jar's cork: a little pop and a clink of glass. */
  jar: () =>
    play((g, t) => {
      tone(g, { f0: 650, f1: 220, at: t, decay: 0.07, gain: 0.18 })
      burst(g, { freq: 1600, q: 3, at: t, decay: 0.03, gain: 0.15 })
      bell(g, { f: 2350, at: t + 0.1, gain: 0.05, decay: 1.4, wet: 0.4 })
      bell(g, { f: 3520, at: t + 0.16, gain: 0.025, decay: 1.1, wet: 0.4 })
    }),

  /** A photo frame being picked up: a gentle tap on glass. */
  frame: () =>
    play((g, t) => {
      bell(g, { f: 1900, at: t, gain: 0.05, decay: 0.5, bright: 0.5, wet: 0.25 })
      tone(g, { f0: 240, f1: 150, at: t, decay: 0.08, gain: 0.1 })
    }),

  /** A time capsule's clasp: heavy metal clunk (lock) or two light clicks (unlock). */
  lock: () =>
    play((g, t) => {
      for (const [f, a, d] of [[220, 0.14, 0.35], [587, 0.08, 0.25], [931, 0.05, 0.18], [1450, 0.03, 0.12]] as const)
        tone(g, { f0: f, at: t, decay: d, gain: a, wet: 0.3 })
      burst(g, { kind: 'brown', filter: 'lowpass', freq: 700, at: t, decay: 0.1, gain: 0.3 })
    }),
  unlock: () =>
    play((g, t) => {
      for (const dt of [0, 0.12]) {
        tone(g, { f0: 1700, f1: 1100, at: t + dt, decay: 0.04, gain: 0.1 })
        burst(g, { freq: 3000, q: 3, at: t + dt, decay: 0.025, gain: 0.12 })
      }
      bell(g, { f: 1320, at: t + 0.25, gain: 0.05, decay: 1, wet: 0.4 })
    }),
  /** A locked capsule rattling when you try it. */
  rattle: () =>
    play((g, t) => {
      for (let i = 0; i < 5; i++) {
        tone(g, { f0: rand(900, 1300), at: t + i * 0.06, decay: 0.05, gain: 0.06 })
        burst(g, { freq: 2600, q: 5, at: t + i * 0.06, decay: 0.02, gain: 0.07 })
      }
    }),

  /** Something dropped into a box: paper fluttering down, then landing. */
  drop: () =>
    play((g, t) => {
      burst(g, { freq: 3600, q: 0.9, at: t, attack: 0.1, decay: 0.45, gain: 0.07, flutter: 19 })
      tone(g, { f0: 210, f1: 120, at: t + 0.55, decay: 0.1, gain: 0.14 })
      burst(g, { kind: 'pink', freq: 1400, q: 1, at: t + 0.55, decay: 0.08, gain: 0.12 })
    }),

  /** Things in a box knocking together; `hard` 0..1. */
  knock: (hard: number) =>
    play((g, t) => {
      const k = Math.min(1, Math.max(0.1, hard))
      burst(g, { kind: 'pink', freq: rand(900, 1700), q: 1.5, at: t, decay: 0.05 + k * 0.04, gain: 0.08 + k * 0.2, pan: rand(-0.3, 0.3) })
      tone(g, { f0: rand(260, 420), f1: 160, at: t, decay: 0.06, gain: 0.05 + k * 0.08 })
    }),

  /** Shaking a box: a rattling shuffle. */
  shake: () =>
    play((g, t) => {
      for (let i = 0; i < 9; i++) {
        const at = t + i * 0.055 + rand(0, 0.02)
        burst(g, { kind: 'pink', freq: rand(800, 2400), q: 1.2, at, decay: 0.05, gain: rand(0.06, 0.13), pan: i % 2 ? 0.25 : -0.25 })
      }
      tone(g, { f0: 120, f1: 80, at: t, decay: 0.3, gain: 0.08 })
    }),

  /** A camera shutter, for photos taken in the app. */
  shutter: () =>
    play((g, t) => {
      burst(g, { freq: 2400, q: 2, at: t, decay: 0.03, gain: 0.36 })
      burst(g, { freq: 1600, q: 2, at: t + 0.07, decay: 0.05, gain: 0.3 })
    }),

  /** A new memory made: a music-box flourish. */
  create: () =>
    play((g, t) => {
      const base = 880
      ;[0, 2, 3, 5].forEach((s, i) => bell(g, { f: note(base, s), at: t + i * 0.09, gain: 0.07, decay: 1.6, wet: 0.45 }))
    }),

  /** A memory removed: a soft puff. */
  poof: () =>
    play((g, t) => {
      burst(g, { kind: 'pink', filter: 'lowpass', freq: 2200, freq1: 200, at: t, attack: 0.02, decay: 0.4, gain: 0.25, wet: 0.3 })
    }),

  /** The robin: a quick song of three to six chirps, from where the window is. */
  chirp: (pan = 0, far = false) =>
    play((g, t) => {
      const n = Math.floor(rand(3, 7))
      const base = rand(2600, 3400)
      let at = t
      for (let i = 0; i < n; i++) {
        const up = Math.random() < 0.6
        const f0 = base * rand(0.85, 1.25)
        tone(g, { f0, f1: up ? f0 * rand(1.3, 1.7) : f0 * rand(0.6, 0.8), at, attack: 0.006, decay: rand(0.05, 0.09), gain: far ? 0.018 : 0.05, pan, wet: far ? 0.5 : 0.2, vibrato: 60 })
        at += rand(0.07, 0.14)
      }
    }),

  /** Wings: a short flutter of feathers. */
  flutter: (pan = 0) =>
    play((g, t) => {
      burst(g, { kind: 'pink', freq: 900, q: 0.8, at: t, attack: 0.02, decay: 0.4, gain: 0.45, pan, flutter: 24 })
    }),

  // ---------------------------------------------------------------- Mochi

  /** Mochi chatters: a few soft syllables while a speech bubble is up. */
  babble: () =>
    play((g, t) => {
      const n = Math.floor(rand(2, 5))
      let at = t
      for (let i = 0; i < n; i++) {
        const f = rand(520, 820)
        tone(g, { f0: f, f1: f * rand(0.8, 1.35), type: 'triangle', at, attack: 0.012, decay: rand(0.06, 0.1), gain: 0.07, wet: 0.15 })
        at += rand(0.08, 0.13)
      }
    }),

  /** One bite of a treat. */
  nom: () =>
    play((g, t) => {
      burst(g, { kind: 'pink', freq: rand(800, 1200), q: 1.6, at: t, decay: 0.06, gain: 0.15 })
      tone(g, { f0: rand(280, 340), f1: 190, type: 'triangle', at: t, decay: 0.06, gain: 0.05 })
    }),

  /** Dango's little bark: two bright yips. */
  yip: (n = 2) =>
    play((g, t) => {
      for (let i = 0; i < n; i++) {
        const f = rand(620, 760)
        tone(g, { f0: f, f1: f * 1.5, type: 'triangle', at: t + i * 0.16, attack: 0.008, decay: 0.09, gain: 0.11, wet: 0.15 })
        burst(g, { kind: 'pink', freq: 1400, q: 2, at: t + i * 0.16, decay: 0.04, gain: 0.05 })
      }
    }),

  /** Miso's mew: a little rise and fall. */
  mew: () =>
    play((g, t) => {
      const f = rand(780, 900)
      tone(g, { f0: f * 0.8, f1: f * 1.25, type: 'triangle', at: t, attack: 0.03, decay: 0.16, gain: 0.08, wet: 0.2 })
      tone(g, { f0: f * 1.2, f1: f * 0.7, type: 'sine', at: t + 0.12, attack: 0.02, decay: 0.2, gain: 0.07, wet: 0.2 })
    }),

  /** A rubber ball hitting the floor. */
  bounce: (hard: number) =>
    play((g, t) => {
      const k = Math.min(1, Math.max(0.08, hard))
      tone(g, { f0: rand(160, 200) + k * 60, f1: 90, type: 'sine', at: t, decay: 0.07 + k * 0.05, gain: 0.08 + k * 0.22 })
      burst(g, { kind: 'pink', freq: 700, q: 1.2, at: t, decay: 0.03, gain: 0.04 + k * 0.08 })
    }),

  /** Happy squeak, rising. */
  happy: () =>
    play((g, t) => {
      tone(g, { f0: 600, f1: 1100, type: 'triangle', at: t, attack: 0.01, decay: 0.12, gain: 0.09 })
      tone(g, { f0: 900, f1: 1500, type: 'triangle', at: t + 0.13, attack: 0.01, decay: 0.16, gain: 0.08, wet: 0.2 })
    }),

  /** Purring while petted. */
  purr: () =>
    play((g, t) => {
      const ctx = g.ctx
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = 26
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 260
      const e = ctx.createGain()
      e.gain.setValueAtTime(0.0001, t)
      e.gain.linearRampToValueAtTime(0.14, t + 0.25)
      e.gain.setValueAtTime(0.14, t + 1.1)
      e.gain.exponentialRampToValueAtTime(0.0001, t + 1.6)
      osc.connect(lp)
      lp.connect(e)
      e.connect(g.sfx)
      osc.start(t)
      osc.stop(t + 1.65)
    }),

  /** Munching food. */
  munch: () =>
    play((g, t) => {
      for (let i = 0; i < 4; i++) {
        const at = t + 0.2 + i * 0.22
        burst(g, { kind: 'pink', freq: rand(700, 1100), q: 1.5, at, decay: 0.07, gain: 0.16 })
        tone(g, { f0: 300, f1: 200, type: 'triangle', at, decay: 0.06, gain: 0.04 })
      }
    }),

  /** Off to fetch: a whistle up. */
  whistle: () =>
    play((g, t) => {
      tone(g, { f0: 900, f1: 1800, at: t, attack: 0.03, decay: 0.3, gain: 0.07, vibrato: 25, wet: 0.3 })
    }),

  /** Digging about: scratchy scrabbles. */
  dig: () =>
    play((g, t) => {
      for (let i = 0; i < 6; i++) burst(g, { freq: rand(1200, 2600), q: 2, at: t + i * 0.12, decay: 0.07, gain: 0.08, pan: rand(-0.2, 0.2) })
    }),

  /** Dance: a bouncy little tune. */
  dance: () =>
    play((g, t) => {
      const base = 660
      ;[0, 2, 4, 2, 5, 4, 2, 0].forEach((s, i) => bell(g, { f: note(base, s), at: t + i * 0.16, gain: 0.05, decay: 0.5, bright: 0.6, wet: 0.3 }))
    }),

  /** Nap: a slow sleepy sigh. */
  yawn: () =>
    play((g, t) => {
      tone(g, { f0: 700, f1: 300, type: 'triangle', at: t, attack: 0.15, decay: 0.8, gain: 0.07, glide: 0.9, wet: 0.3 })
    }),

  /** A gift: ta-da. */
  tada: () =>
    play((g, t) => {
      const base = 784
      ;[0, 3, 5, 7].forEach((s, i) => bell(g, { f: note(base, s), at: t + i * 0.07, gain: 0.07, decay: 1.4, wet: 0.45 }))
    }),

  /** Mochi heard you: a short "hm?" chirp. */
  hm: () =>
    play((g, t) => {
      tone(g, { f0: 500, f1: 760, type: 'triangle', at: t, attack: 0.02, decay: 0.14, gain: 0.08 })
    }),

  /** Burn after reading: a match strike, then a soft roar of flame that crackles out. */
  burn: () =>
    play((g, t) => {
      burst(g, { freq: 3200, q: 1.5, at: t, decay: 0.08, gain: 0.22 })
      burst(g, { kind: 'brown', filter: 'lowpass', freq: 900, at: t + 0.05, attack: 0.25, decay: 1.4, gain: 0.5, wet: 0.2 })
      for (let i = 0; i < 14; i++) burst(g, { freq: rand(1800, 4200), q: 6, at: t + 0.15 + Math.random() * 1.3, decay: 0.02, gain: rand(0.04, 0.1) })
    }),

  /** A wooden drawer running out (or in) on its runners, with a soft knock at the end. */
  drawer: (open: boolean) =>
    play((g, t) => {
      burst(g, { kind: 'brown', filter: 'bandpass', freq: open ? 500 : 700, freq1: open ? 900 : 450, q: 1.2, at: t, attack: 0.04, decay: 0.32, gain: 0.32 })
      burst(g, { kind: 'pink', filter: 'highpass', freq: 2500, at: t + 0.03, decay: 0.25, gain: 0.04 })
      tone(g, { f0: rand(130, 160), f1: 80, at: t + 0.34, decay: 0.12, gain: 0.14 })
      burst(g, { kind: 'brown', filter: 'lowpass', freq: 800, at: t + 0.34, decay: 0.06, gain: 0.18 })
    }),
  /** A cupboard door: a short creak, or the click of it shutting. */
  cupboard: (open: boolean) =>
    play((g, t) => {
      if (open) {
        tone(g, { f0: rand(380, 430), f1: rand(250, 300), type: 'sawtooth', at: t + 0.04, attack: 0.08, decay: 0.45, gain: 0.025, vibrato: 7 })
        burst(g, { freq: 2200, q: 5, at: t, decay: 0.03, gain: 0.12 })
      } else {
        tone(g, { f0: 150, f1: 90, at: t, decay: 0.12, gain: 0.16 })
        burst(g, { freq: 2600, q: 4, at: t + 0.02, decay: 0.03, gain: 0.2 })
      }
    }),
  /** A lamp's little switch. */
  lampSwitch: (on: boolean) =>
    play((g, t) => {
      burst(g, { freq: on ? 3400 : 2600, q: 6, at: t, decay: 0.018, gain: 0.22 })
      tone(g, { f0: on ? 1900 : 1300, at: t, decay: 0.03, gain: 0.05 })
    }),
  /** Curtain rings sliding along the rod and the swish of the fabric. */
  curtains: () =>
    play((g, t) => {
      burst(g, { kind: 'pink', filter: 'bandpass', freq: 1800, freq1: 1200, q: 0.8, at: t, attack: 0.1, decay: 0.7, gain: 0.07 })
      for (let i = 0; i < 6; i++) burst(g, { freq: rand(3500, 5200), q: 8, at: t + i * 0.08 + Math.random() * 0.03, decay: 0.02, gain: 0.05 })
    }),
}


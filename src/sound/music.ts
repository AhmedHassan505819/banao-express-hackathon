import { moodFx } from '../moodFx'
import { audio, bell, rand, useSound, whenReady } from './engine'

/**
 * A quiet music-box lullaby that never quite repeats: a slow waltz over four chords, the melody
 * wandering over the chord's notes with rests in between, and a pause every few phrases so it
 * breathes. Scheduled a little ahead of time, the usual Web Audio way, so timing stays steady.
 */

const BPM = 76
/** One beat in seconds: a little quicker or slower with the room's mood (see learn.ts). */
const beat = () => 60 / (BPM * moodFx.tempo)

// F major: I - vi - IV - V, then I - iii - IV - V (MIDI note numbers)
const PROGRESSIONS = [
  [
    [53, 57, 60, 65, 69, 72],
    [50, 57, 62, 65, 69, 74],
    [46, 58, 62, 65, 70, 74],
    [48, 55, 60, 64, 67, 72],
  ],
  [
    [53, 57, 60, 65, 69, 72],
    [45, 57, 60, 64, 69, 72],
    [46, 58, 62, 65, 70, 74],
    [48, 55, 60, 64, 67, 72],
  ],
]

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)

let started = false
let next = 0 // audio time of the next bar
let bar = 0
let melody = 4 // index into the chord's upper notes
let restBars = 0

function scheduleBar(at: number) {
  const g = audio()!
  const BEAT = beat()
  const prog = PROGRESSIONS[Math.floor(bar / 8) % PROGRESSIONS.length]
  const chord = prog[Math.floor(bar / 2) % prog.length]

  // a pause of a bar or two every few phrases
  if (restBars > 0) {
    restBars--
    bar++
    return
  }
  if (bar > 0 && bar % 16 === 0 && Math.random() < 0.6) restBars = 1 + Math.floor(Math.random() * 2)

  // bass on the downbeat, a soft middle note on beat two or three
  bell(g, { f: hz(chord[0] + 12), at, gain: 0.05, decay: 2.6, bright: 0.4, bus: g.music, wet: 0.5 })
  if (Math.random() < 0.7) bell(g, { f: hz(chord[1] + 12), at: at + BEAT * (Math.random() < 0.5 ? 1 : 2), gain: 0.03, decay: 1.8, bright: 0.4, bus: g.music, wet: 0.5 })

  // melody: eighth-note steps over the upper chord tones, an octave up, with rests
  const top = chord.slice(2).map((n) => n + 12)
  for (let step = 0; step < 6; step++) {
    if (Math.random() < (step % 2 ? 0.62 : 0.28)) continue
    melody = Math.max(0, Math.min(top.length - 1, melody + Math.round(rand(-1.4, 1.4))))
    const f = hz(top[melody])
    bell(g, { f, at: at + step * (BEAT / 2) + rand(0, 0.012), gain: rand(0.04, 0.06), decay: 1.7, bright: 0.8, bus: g.music, wet: 0.55, pan: rand(-0.2, 0.2) })
  }
  bar++
}

/** Start the scheduler (once). It only plays while music is switched on. */
export function startMusic() {
  if (started) return
  started = true
  whenReady((g) => {
    next = g.ctx.currentTime + 1.5
    window.setInterval(() => {
      const ctx = g.ctx
      if (ctx.state !== 'running') return
      if (!useSound.getState().music) {
        next = Math.max(next, ctx.currentTime + 0.5)
        return
      }
      while (next < ctx.currentTime + 0.6) {
        if (next < ctx.currentTime) next = ctx.currentTime + 0.05
        scheduleBar(next)
        next += beat() * 3
      }
    }, 150)
  })
}

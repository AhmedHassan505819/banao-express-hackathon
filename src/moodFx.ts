import { FEEL, roomMood } from './learn'

/**
 * The room's mood as the renderer and the music read it, eased so a new stamp drifts in over a few
 * seconds. No three.js in here: the music is part of the first download.
 */
export const moodFx = { tint: '#fff8f0', amount: 0, sun: 1, fill: 1, glow: 0, tempo: 1 }

let feel: (typeof FEEL)[keyof typeof FEEL] | null = null
let next = 0

export function tickMood(dt: number) {
  // the answer only changes when the diary does: looking twice a second is plenty
  const t = performance.now()
  if (t > next) {
    next = t + 500
    const m = roomMood()
    feel = m && FEEL[m.mood]
  }
  const k = Math.min(1, dt * 0.8)
  if (feel) moodFx.tint = feel.tint
  moodFx.amount += ((feel ? 1 : 0) - moodFx.amount) * k
  moodFx.sun += ((feel?.sun ?? 1) - moodFx.sun) * k
  moodFx.fill += ((feel?.fill ?? 1) - moodFx.fill) * k
  moodFx.glow += ((feel?.glow ?? 0) - moodFx.glow) * k
  moodFx.tempo = feel?.tempo ?? 1
}

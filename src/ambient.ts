/**
 * The room's weather: a breeze that gusts now and then, clouds that drift over the sun, birds that
 * cross the window and a magpie that sometimes drops by. Everything moving in the room reads from
 * here, so the curtains, the leaves outside and their dappled shadows all sway to the same gust.
 */

import { Color } from 'three'
import { calm } from './a11y'
import { homeFx } from './homeFx'
import { sky, tickSky } from './sky'

const rand = (a: number, b: number) => a + Math.random() * (b - a)

/** Colour of the light through the window: warm sun, orange at golden hour, blue moonlight. */
export const sunColor = new Color('#ffdcaa')
const SUN = new Color('#ffdcaa')
const GOLD = new Color('#ffab6b')
const MOON = new Color('#9fb6ff')
const GREY = new Color('#e4e8f0')

export interface Bird {
  x: number // 0..1 across the window view
  y: number
  vx: number
  size: number
  phase: number
}

export const ambient = {
  time: 0,
  /** 0 = still air, 1 = a proper gust */
  breeze: 0.25,
  /** 1 = full sun, lower while a cloud passes over it */
  sun: 1,
  birds: [] as Bird[],
  /** a magpie visiting the windowsill: when it arrived, and how long it stays (seconds) */
  magpie: null as null | { since: number; stay: number; x: number; leaving: number | null },
}

/** Shared shader uniforms (the light shaft, sunlit floor, dust and swaying plants all use them). */
export const uniforms = {
  uTime: { value: 0 },
  uBreeze: { value: 0.25 },
  uSun: { value: 1 },
}

let breezeTarget = 0.25
let sunTarget = 1
const next = { gust: 2, cloud: rand(14, 22), clear: Infinity, birds: rand(4, 8), magpie: rand(14, 22) }

/** Advance the weather by `dt` seconds. Called once a frame. */
export function tickAmbient(dt: number) {
  const a = ambient
  a.time += dt
  const t = a.time

  if (t > next.gust) {
    // mostly gentle air, sometimes a real gust
    breezeTarget = calm() ? 0.04 : Math.random() < 0.3 ? rand(0.65, 1) : rand(0.08, 0.4)
    next.gust = t + rand(4, 11)
  }
  if (t > next.cloud) {
    sunTarget = rand(0.45, 0.72)
    next.clear = t + rand(4, 9)
    next.cloud = Infinity
  }
  if (t > next.clear) {
    sunTarget = 1
    next.clear = Infinity
    next.cloud = t + rand(22, 50)
  }
  tickSky(dt)
  const quiet = sky.night > 0.5 || sky.rain > 0.5 // no birds about at night or in the rain
  if (t > next.birds && quiet) next.birds = t + rand(10, 24)
  if (t > next.birds) {
    // a lone bird, or a small loose V of them at one depth
    const n = Math.random() < 0.4 ? 1 : Math.floor(rand(3, 6))
    const dir = Math.random() < 0.5 ? 1 : -1
    const y = rand(0.12, 0.42)
    const depth = rand(0.55, 1.3)
    const speed = rand(0.09, 0.13) * (0.7 + depth * 0.4)
    for (let i = 0; i < n; i++) {
      const rank = Math.ceil(i / 2) // 0 leads, then pairs fan out behind it
      const side = i % 2 ? 1 : -1
      a.birds.push({
        x: dir > 0 ? -0.08 - rank * 0.07 : 1.08 + rank * 0.07,
        y: y + side * rank * 0.045 + rand(-0.01, 0.01),
        vx: dir * speed * rand(0.97, 1.03),
        size: depth * rand(0.9, 1.08),
        phase: rand(0, 1.7),
      })
    }
    next.birds = t + rand(10, 24)
  }
  a.birds = a.birds.filter((b) => {
    b.x += b.vx * dt
    b.y += Math.sin(t * 0.9 + b.phase * 3) * 0.006 * dt
    return b.x > -0.6 && b.x < 1.6
  })
  if (t > next.magpie && !a.magpie && quiet) next.magpie = t + rand(20, 40)
  if (t > next.magpie && !a.magpie) {
    a.magpie = { since: t, stay: rand(9, 15), x: rand(-0.45, 0.45), leaving: null }
  }
  if (a.magpie && a.magpie.leaving === null && t - a.magpie.since > a.magpie.stay) a.magpie.leaving = t
  if (a.magpie?.leaving != null && t - a.magpie.leaving > 1.2) {
    a.magpie = null
    next.magpie = t + rand(40, 80)
  }

  // ease towards the targets so nothing ever jumps
  a.breeze += (breezeTarget - a.breeze) * Math.min(1, dt * 0.9)
  a.sun += (sunTarget - a.sun) * Math.min(1, dt * 0.6)
  uniforms.uTime.value = t
  uniforms.uBreeze.value = a.breeze
  // sunlight through the window: dimmed by passing clouds and grey skies, only a faint moonbeam at night
  const light = a.sun * sky.day * (1 - 0.85 * sky.overcast) + 0.3 * sky.night * (1 - 0.7 * sky.overcast)
  // drawn curtains let only a thin glow round their edges
  uniforms.uSun.value = light * (0.1 + 0.9 * homeFx.curtain)
  sunColor.copy(SUN).lerp(GOLD, sky.golden * 0.85).lerp(GREY, sky.overcast * sky.day * 0.6).lerp(MOON, sky.night)
}

/** Shoo the magpie off the windowsill. */
export function shooMagpie() {
  if (ambient.magpie && ambient.magpie.leaving === null) ambient.magpie.leaving = ambient.time
}

/**
 * Sideways sway of the leaves outside (and their shadows), in metres at the window. Same formula in
 * the GLSL below and the window view, so shadows match the branch you can see.
 */
export const leafSway = (t: number, breeze: number) => [
  (Math.sin(t * 1.3) * 0.6 + Math.sin(t * 2.9) * 0.3) * (0.03 + 0.07 * breeze),
  Math.cos(t * 1.7) * 0.4 * (0.03 + 0.07 * breeze),
]

/** GLSL: how much sunlight reaches a point (window-local coords, glass at z = 0, +z into the room). */
export const WINDOW_LIGHT_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uWin; // half width, half height, centre height of the window opening
uniform float uTime;
uniform float uBreeze;
uniform float uSun;

float hash12(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return vnoise(p) * 0.55 + vnoise(p * 2.07 + 3.1) * 0.3 + vnoise(p * 4.3 + 7.7) * 0.15; }

float windowLight(vec3 p) {
  if (p.z < 0.0) return 0.0;
  float s = p.z / uSunDir.z;                       // distance travelled since the glass
  vec2 q = p.xy - uSunDir.xy * s - vec2(0.0, uWin.z); // where that ray came through the window
  float soft = 0.01 + 0.035 * s;                   // the penumbra widens with distance, like real sun
  vec2 d = (uWin.xy - 0.045) - abs(q);
  float pane = smoothstep(-soft, soft, min(d.x, d.y));
  float bars = smoothstep(0.025 - soft, 0.025 + soft, abs(q.x)) * smoothstep(0.025 - soft, 0.025 + soft, abs(q.y));
  // leaves on the branch outside, top-left of the window, swaying with the breeze
  float amp = 0.03 + 0.07 * uBreeze;
  vec2 sway = vec2(sin(uTime * 1.3) * 0.6 + sin(uTime * 2.9) * 0.3, cos(uTime * 1.7) * 0.4) * amp;
  float corner = 1.0 - smoothstep(0.25, 1.0, length((q - vec2(-uWin.x, uWin.y)) / vec2(1.1, 0.95)));
  float leaves = smoothstep(0.42, 0.6 + soft * 2.0, fbm((q - sway) * 6.5));
  float dapple = mix(1.0, leaves, corner * 0.9);
  return pane * bars * dapple;
}
`

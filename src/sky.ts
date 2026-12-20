import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Time of day and weather outside the window. By default both follow the real world: the sun rises
 * and sets with your clock (later and earlier in winter), and each day has its own weather, snowy
 * more often than not in the depth of winter. Either can be pinned from the sky menu.
 */

export type TimeChoice = 'auto' | 'morning' | 'day' | 'evening' | 'night'
export type WeatherChoice = 'auto' | 'clear' | 'rain' | 'snow'
export type Weather = Exclude<WeatherChoice, 'auto'>

export const useSky = create<{
  time: TimeChoice
  weather: WeatherChoice
  setTime: (t: TimeChoice) => void
  setWeather: (w: WeatherChoice) => void
}>()(
  persist(
    (set) => ({
      time: 'auto',
      weather: 'auto',
      setTime: (time) => set({ time }),
      setWeather: (weather) => set({ weather }),
    }),
    { name: 'memory-house-sky' },
  ),
)

const dayOfYear = (d: Date) => Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86400000)

/** Sunrise and sunset in hours, roughly as at a mid-northern latitude: about 9 hours of day in December, 15 in June. */
export function sunTimes(d = new Date()) {
  const length = 12 - 3 * Math.cos((2 * Math.PI * (dayOfYear(d) + 10)) / 365)
  const noon = 12.4
  return [noon - length / 2, noon + length / 2] as const
}

/**
 * How high the sun is, -1..1: 0 at sunrise and sunset, 1 at noon, below zero through the night
 * (about -0.2 is the end of twilight).
 */
function elevationAt(d: Date) {
  const h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600
  const [rise, set] = sunTimes(d)
  if (h >= rise && h <= set) return Math.sin((Math.PI * (h - rise)) / (set - rise))
  const night = 24 - (set - rise)
  const since = h > set ? h - set : h + 24 - set
  return -Math.sin((Math.PI * since) / night)
}

const PINNED: Record<Exclude<TimeChoice, 'auto'>, number> = { morning: 0.3, day: 1, evening: 0.06, night: -0.75 }

/** Same answer all day, different from one day to the next. */
function seeded(d: Date) {
  let x = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate()
  x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
  x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296
}

/** Today's weather: snow on most days from December to February, rain now and then otherwise. */
export function todaysWeather(d = new Date()): Weather {
  const r = seeded(d)
  const m = d.getMonth()
  if (m === 11 || m <= 1) return r < 0.7 ? 'snow' : 'clear'
  if (m === 2 || m === 10) return r < 0.3 ? 'rain' : r < 0.38 ? 'snow' : 'clear'
  return r < 0.22 ? 'rain' : 'clear'
}

export function currentWeather(): Weather {
  const w = useSky.getState().weather
  return w === 'auto' ? todaysWeather() : w
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** What the scene reads. Eased towards `skyTargets()` every frame, so changes drift in. */
export const sky = {
  /** 0..1 how much the sun is out (0 at night) */
  day: 1,
  /** 0..1 the low warm light of sunrise and sunset */
  golden: 0,
  /** 0..1 dark: stars, moon, lamps up */
  night: 0,
  rain: 0,
  snow: 0,
  /** 0..1 grey cloud over everything (rain or snow) */
  overcast: 0,
}

/** A time of day held for a while, whatever the setting says (waking up to morning after a sleep). */
export const skyOverride: { time: Exclude<TimeChoice, 'auto'> | null; until: number } = { time: null, until: 0 }

export function skyTargets() {
  const time = skyOverride.time && Date.now() < skyOverride.until ? skyOverride.time : useSky.getState().time
  const e = time === 'auto' ? elevationAt(new Date()) : PINNED[time]
  const w = currentWeather()
  return {
    day: smooth(-0.06, 0.22, e),
    golden: smooth(-0.2, 0.0, e) * (1 - smooth(0.12, 0.42, e)),
    night: 1 - smooth(-0.22, -0.02, e),
    rain: w === 'rain' ? 1 : 0,
    snow: w === 'snow' ? 1 : 0,
    overcast: w === 'rain' ? 0.85 : w === 'snow' ? 0.55 : 0,
  }
}

/** Ease the sky towards where it should be; about three seconds to swing from day to night. */
export function tickSky(dt: number) {
  const t = skyTargets()
  const k = Math.min(1, dt * 0.9)
  for (const key of Object.keys(sky) as (keyof typeof sky)[]) sky[key] += (t[key] - sky[key]) * k
}

/** Jump straight to the target sky (on first load, so the room doesn't fade in from noon). */
export function settleSky() {
  Object.assign(sky, skyTargets())
}
settleSky()

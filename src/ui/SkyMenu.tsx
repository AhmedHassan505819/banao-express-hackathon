import { CloudRain, Moon, Snowflake, Sun, Sunset } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { currentWeather, skyTargets, todaysWeather, useSky, type TimeChoice, type WeatherChoice } from '../sky'

const TIMES: { id: TimeChoice; label: string }[] = [
  { id: 'auto', label: 'Now' },
  { id: 'morning', label: 'Morning' },
  { id: 'day', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
  { id: 'night', label: 'Night' },
]
const WEATHERS: { id: WeatherChoice; label: string }[] = [
  { id: 'auto', label: "Today's" },
  { id: 'clear', label: 'Clear' },
  { id: 'rain', label: 'Rain' },
  { id: 'snow', label: 'Snow' },
]

/** The sky as it is now, as an icon and a few words. */
function useLook() {
  const time = useSky((s) => s.time)
  const weather = useSky((s) => s.weather)
  const [, tick] = useState(0)
  // following the clock, the answer changes as the day goes on
  useEffect(() => {
    if (time !== 'auto') return
    const id = setInterval(() => tick((n) => n + 1), 60_000)
    return () => clearInterval(id)
  }, [time])
  const t = skyTargets()
  const w = currentWeather()
  const when = t.night > 0.5 ? 'night' : t.golden > 0.4 ? (new Date().getHours() < 12 && time === 'auto') || time === 'morning' ? 'sunrise' : 'sunset' : 'day'
  const Icon = w === 'snow' ? Snowflake : w === 'rain' ? CloudRain : when === 'night' ? Moon : when === 'day' ? Sun : Sunset
  const words = `${w === 'snow' ? 'Snowing' : w === 'rain' ? 'Raining' : 'Clear'}, ${when === 'day' ? 'daytime' : when}`
  return { Icon, words, time, weather }
}

/** The weather and time of day outside the window: follows the real world unless pinned here. */
export function SkyMenu() {
  const { Icon, words, time, weather } = useLook()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const { setTime, setWeather } = useSky.getState()

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', away)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('pointerdown', away)
      window.removeEventListener('keydown', esc)
    }
  }, [open])

  return (
    <div className="sky-menu" ref={root}>
      <button className="ghost icon" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="dialog" aria-label={`Outside: ${words}. Change the time or weather`} title={`Outside: ${words}`}>
        <Icon size={16} strokeWidth={2.25} aria-hidden />
      </button>
      {open && (
        <div className="sky-pop" role="dialog" aria-label="Outside the window">
          <p className="sky-now">{words}</p>
          <h3>Time of day</h3>
          <div className="chips">
            {TIMES.map((o) => (
              <button key={o.id} className={time === o.id ? 'on' : ''} aria-pressed={time === o.id} onClick={() => setTime(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
          <h3>Weather</h3>
          <div className="chips">
            {WEATHERS.map((o) => (
              <button key={o.id} className={weather === o.id ? 'on' : ''} aria-pressed={weather === o.id} onClick={() => setWeather(o.id)}>
                {o.label}
              </button>
            ))}
          </div>
          <p className="muted small">
            {time === 'auto' ? 'The sun follows your clock' : 'Time of day is pinned'}
            {weather === 'auto' ? `, and today it's ${todaysWeather() === 'clear' ? 'clear' : todaysWeather() === 'rain' ? 'rainy' : 'snowy'}.` : '.'}
          </p>
        </div>
      )}
    </div>
  )
}

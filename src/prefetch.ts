import { MODELS, preloadModel, type ModelName } from './components/Model'
import { modelOf } from './memories'
import { usePet } from './pet'
import { getLayout, useStore } from './store'

/**
 * Models load as they're needed instead of all at once: the room you're in first, so the page is
 * ready quickly even on a phone, then the rest of your house in quiet moments, one model at a time,
 * so walking into another room finds its furniture already there.
 */

/** Always somewhere on screen: the pets, the robin and the side tables memories stand on. */
const ALWAYS = (): ModelName[] => [usePet.getState().chosen, 'songbird', 'side_table']

/** Everything room `id` shows: its furniture and the memories kept in it. */
export function modelsFor(id: string): ModelName[] {
  const layout = getLayout(id)
  if (!layout) return []
  const out = new Set<ModelName>(ALWAYS())
  for (const d of layout.decor) out.add(d.model)
  for (const m of Object.values(useStore.getState().memories)) if (m.room === id) out.add(modelOf(m))
  return [...out]
}

let queue: ModelName[] = []
let running = false

const idle = (fn: () => void) => {
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(fn, { timeout: 1500 })
  else setTimeout(fn, 200) // Safari has no idle callback
}

function pump() {
  const next = queue.shift()
  if (!next) return void (running = false)
  preloadModel(next)
  // one at a time with a pause between, so parsing never stutters what's on screen
  window.setTimeout(() => idle(pump), 180)
}

/**
 * Fetch, in the background, what the rest of the house needs: the other rooms (the ones behind this
 * room's doors first), then every kind of memory you might make. On a data-saver connection, only
 * the rooms next door.
 */
export function prefetchHouse() {
  const s = useStore.getState()
  const here = s.room
  const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  const doors = getLayout(here)?.doors.map((d) => d.to) ?? []
  const rest = Object.keys(s.rooms).filter((id) => id !== here && !doors.includes(id))
  const want: ModelName[] = []
  for (const id of save ? doors : [...doors, ...rest]) want.push(...modelsFor(id))
  if (!save) want.push(...(['keepsake_box', 'heart_box', 'shoebox', 'biscuit_tin', 'suitcase', 'diary', 'time_capsule', 'photo_frame', 'memory_jar'] as ModelName[]))
  queue = [...new Set([...queue, ...want])].filter((m) => MODELS.includes(m))
  if (!running && queue.length) {
    running = true
    idle(pump)
  }
}

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { settleSky, skyOverride } from './sky'
import { usePet } from './pet'
import { sfx } from './sound/sfx'
import { useStore } from './store'

/**
 * The house's own switches: which lamps are on and which curtains are drawn (kept between visits),
 * which drawers and doors stand open (not kept: everything is tidied away when you leave a room),
 * and going to bed.
 */
interface Home {
  /** "<room>:<decor index>" → false when that lamp is switched off (lamps start on) */
  lights: Record<string, boolean>
  /** room id → true when its curtains are drawn */
  curtains: Record<string, boolean>
  /** "<room>:<decor index>:<pivot name>" → open */
  open: Record<string, boolean>
  sleeping: 'awake' | 'falling' | 'waking'
  toggleLight: (key: string) => void
  toggleCurtains: (room: string) => void
  toggleOpen: (key: string, to?: boolean) => void
}

export const useHome = create<Home>()(
  persist(
    (set, get) => ({
      lights: {},
      curtains: {},
      open: {},
      sleeping: 'awake',
      toggleLight: (key) => set({ lights: { ...get().lights, [key]: get().lights[key] === false } }),
      toggleCurtains: (room) => set({ curtains: { ...get().curtains, [room]: !get().curtains[room] } }),
      toggleOpen: (key, to) => set({ open: { ...get().open, [key]: to ?? !get().open[key] } }),
    }),
    { name: 'memory-house-home', partialize: (s) => ({ lights: s.lights, curtains: s.curtains }) },
  ),
)

// leaving a room closes what was left open in it
useStore.subscribe((s, prev) => {
  if (s.room !== prev.room && Object.keys(useHome.getState().open).length) useHome.setState({ open: {} })
})

export const lightOn = (room: string, index: number) => useHome.getState().lights[`${room}:${index}`] !== false

export { homeFx } from './homeFx'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Lights out, curtains drawn, a night's sleep, and a sunny morning. */
export async function goToSleep(lampKeys: string[]) {
  const home = useHome.getState()
  if (home.sleeping !== 'awake') return
  const room = useStore.getState().room
  useHome.setState({ sleeping: 'falling' })
  sfx.yawn()
  usePet.getState().act('nap', 'mochi')
  setTimeout(() => usePet.getState().act('nap', 'dango'), 300)
  if (!home.curtains[room]) home.toggleCurtains(room)
  for (const k of lampKeys) {
    if (useHome.getState().lights[k] === false) continue
    await wait(260)
    useHome.getState().toggleLight(k)
    sfx.click()
  }
  await wait(2600)
  // morning comes while the screen is dark
  skyOverride.time = 'morning'
  skyOverride.until = Date.now() + 4 * 60_000
  settleSky()
  useHome.setState({ sleeping: 'waking' })
  await wait(900)
  useHome.getState().toggleCurtains(room)
  sfx.tada()
  await wait(2400)
  useHome.setState({ sleeping: 'awake' })
}

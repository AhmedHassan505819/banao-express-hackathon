import { isLocked, isSealed, type Memory } from '../memories'
import { usePet, type PetAction } from '../pet'
import { useStore } from '../store'
import { initAudio } from './engine'
import { startMusic } from './music'
import { sfx } from './sfx'

/**
 * Listens to the house and plays what fits: most sounds follow from a change in the stores (a memory
 * picked up, a door opened, a box opened), so the components that cause them need no sound code.
 */

const OPEN: Record<Memory['kind'], () => void> = {
  box: sfx.lid,
  diary: sfx.page,
  jar: sfx.jar,
  frame: sfx.frame,
  capsule: sfx.lid,
}

const ADD: Record<Memory['kind'], () => void> = {
  box: sfx.drop,
  diary: sfx.page,
  jar: sfx.jar,
  frame: sfx.frame,
  capsule: sfx.drop,
}

const PET: Partial<Record<PetAction, () => void>> = {
  pet: sfx.purr,
  feed: sfx.munch,
  fetch: sfx.whistle,
  dig: sfx.dig,
  dance: sfx.dance,
  nap: sfx.yawn,
  gift: sfx.tada,
  come: sfx.happy,
}

let bound = false

export function bindSounds() {
  if (bound) return
  bound = true
  initAudio()
  startMusic()

  useStore.subscribe((s, p) => {
    // carrying memories about
    if (s.held !== p.held) {
      if (s.held && !p.held) sfx.pickUp()
      else if (!s.held && p.held && s.memories[p.held]) sfx.place()
    }

    // opening and closing a memory
    if (s.inspecting !== p.inspecting) {
      const m = s.inspecting ? s.memories[s.inspecting] : null
      if (m) {
        if (m.kind === 'capsule' && isLocked(m)) sfx.rattle()
        else if (m.kind === 'capsule' && isSealed(m)) sfx.unlock()
        else OPEN[m.kind]()
      } else if (p.inspecting) sfx.unpop()
    }

    // doors and travel
    if (s.openingDoor && !p.openingDoor) sfx.door()
    else if (s.phase === 'traveling' && p.phase !== 'traveling' && !s.openingDoor) sfx.whoosh()
    if (s.room !== p.room && p.phase === 'traveling') sfx.whoosh()

    // the house plan
    if (s.plan !== p.plan) (s.plan === 'closed' ? sfx.unpop : sfx.pop)()

    // memories made, filled, sealed and thrown away (but not a whole house loading at once)
    if (s.memories !== p.memories && s.rooms === p.rooms) {
      const now = Object.keys(s.memories).length
      const before = Object.keys(p.memories).length
      if (now === before + 1) sfx.create()
      else if (now === before - 1) sfx.poof()
      else if (now === before)
        for (const id in s.memories) {
          const a = s.memories[id]
          const b = p.memories[id]
          if (!b || a === b) continue
          if (a.things.length > b.things.length) ADD[a.kind]()
          else if (a.things.length < b.things.length) sfx.poof()
          if (a.sealedAt && !b.sealedAt) sfx.lock()
        }
    }
  })

  usePet.subscribe((s, p) => {
    if (s.menu && !p.menu) sfx.hm()
    if (s.action !== p.action && s.action) PET[s.action]?.()
    else if (s.say && s.sayAt !== p.sayAt) sfx.babble()
  })

  // a soft tick for every button (the 3D scene has its own sounds)
  window.addEventListener(
    'click',
    (e) => {
      const el = (e.target as HTMLElement | null)?.closest('button, [role="button"], a[href], summary, label.option')
      if (el && !(el as HTMLButtonElement).disabled) sfx.click()
    },
    { capture: true, passive: true },
  )
}

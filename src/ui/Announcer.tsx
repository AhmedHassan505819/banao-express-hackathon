import { useEffect } from 'react'
import { announce, useAccess, useAnnounce } from '../a11y'
import { usePet } from '../pet'
import { hush, speakMemory } from '../speech'
import { useStore } from '../store'

/** Says in words what otherwise only happens in the picture: arriving in a room, what the pet says, picking things up. */
export function Announcer() {
  const line = useAnnounce((s) => s.line)

  useEffect(() => {
    const offStore = useStore.subscribe((s, p) => {
      if (s.room !== p.room && s.rooms[s.room]) {
        const n = Object.values(s.memories).filter((m) => m.room === s.room).length
        announce(`${s.rooms[s.room].name}. ${n === 1 ? '1 memory' : `${n} memories`} here.`)
      }
      if (s.held && s.held !== p.held) announce(`You're carrying ${s.memories[s.held].title}.`)
      if (s.inspecting !== p.inspecting) {
        const m = s.inspecting ? s.memories[s.inspecting] : null
        if (m) speakMemory(m)
        else hush()
      }
    })
    const offPet = usePet.subscribe((s, p) => {
      if (s.say && s.sayAt !== p.sayAt) announce(s.say)
    })
    const offAccess = useAccess.subscribe((s, p) => {
      if (p.speak && !s.speak) hush()
    })
    return () => {
      offStore()
      offPet()
      offAccess()
      hush()
    }
  }, [])

  return (
    <p className="sr-only" role="status" aria-live="polite">
      {line}
    </p>
  )
}

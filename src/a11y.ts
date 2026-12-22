import { useEffect, useRef, useSyncExternalStore } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

/**
 * Accessibility settings. Each one starts from what the device already asks for (less motion, more
 * contrast) and can be changed here for this site only. They're written onto <html> as data
 * attributes, which ui/access.css reads; 3D code asks `calm()`.
 */

export const TEXT_SIZES = [
  { id: 1, label: 'Normal' },
  { id: 1.15, label: 'Large' },
  { id: 1.3, label: 'Largest' },
] as const

interface Access {
  text: number
  /** null: follow the device */
  contrast: boolean | null
  motion: boolean | null
  /** Swap the handwriting font for a plain one. */
  plainWriting: boolean
  /** Read a memory out loud when it's opened. */
  speak: boolean
  /** The settings dialog. Not saved. */
  open: boolean
  change: (patch: Partial<Pick<Access, 'text' | 'contrast' | 'motion' | 'plainWriting' | 'speak' | 'open'>>) => void
}

export const useAccess = create<Access>()(
  persist(
    (set) => ({
      text: 1,
      contrast: null,
      motion: null,
      plainWriting: false,
      speak: false,
      open: false,
      change: (patch) => set(patch),
    }),
    {
      name: 'memory-house-access',
      partialize: ({ text, contrast, motion, plainWriting, speak }) => ({ text, contrast, motion, plainWriting, speak }),
    },
  ),
)

const osMotion = matchMedia('(prefers-reduced-motion: reduce)')
const osContrast = matchMedia('(prefers-contrast: more)')

/** Less motion wanted: camera moves become cuts and the air in the room goes still. */
export const calm = () => useAccess.getState().motion ?? osMotion.matches
export const strong = () => useAccess.getState().contrast ?? osContrast.matches

const watch = (fn: () => void) => {
  const off = useAccess.subscribe(fn)
  osMotion.addEventListener('change', fn)
  osContrast.addEventListener('change', fn)
  return () => {
    off()
    osMotion.removeEventListener('change', fn)
    osContrast.removeEventListener('change', fn)
  }
}
export const useCalm = () => useSyncExternalStore(watch, calm)
export const useStrong = () => useSyncExternalStore(watch, strong)

function apply() {
  const s = useAccess.getState()
  const root = document.documentElement
  root.style.fontSize = s.text === 1 ? '' : `${s.text * 100}%`
  root.toggleAttribute('data-calm', calm())
  root.toggleAttribute('data-strong', strong())
  root.toggleAttribute('data-plain', s.plainWriting)
}
apply()
watch(apply)

// ------------------------------------------------------------------ announcements

/** What a screen reader hears about things that only happen in the 3D room (see ui/Announcer). */
export const useAnnounce = create<{ line: string }>(() => ({ line: '' }))
export const announce = (line: string) => useAnnounce.setState({ line })

// ------------------------------------------------------------------ dialogs

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * Keyboard manners for a dialog: focus moves in when it opens, Tab stays inside, Escape closes it
 * and focus goes back to where it came from.
 */
export function useDialog<T extends HTMLElement>({ on = true, trap = true, onEscape }: { on?: boolean; trap?: boolean; onEscape?: () => void } = {}) {
  const ref = useRef<T>(null)
  const before = useRef<Element | null>(null)
  const escape = useRef(onEscape)
  escape.current = onEscape
  // read while rendering: by the time effects run, an autofocused field has already taken focus
  if (on && !before.current) before.current = document.activeElement
  if (!on) before.current = null

  useEffect(() => {
    const el = ref.current
    if (!on || !el) return
    const from = before.current
    if (!el.contains(document.activeElement)) {
      el.tabIndex = -1
      el.focus({ preventScroll: true })
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && escape.current) {
        e.stopPropagation()
        escape.current()
      }
      if (e.key !== 'Tab' || !trap) return
      const all = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null || n.getClientRects().length)
      if (!all.length) return e.preventDefault()
      const at = document.activeElement
      const edge = e.shiftKey ? all[0] : all[all.length - 1]
      if (at === edge || at === el || !el.contains(at)) {
        if (at === el && !e.shiftKey) return
        e.preventDefault()
        ;(e.shiftKey ? all[all.length - 1] : all[0]).focus()
      }
    }
    el.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('keydown', key)
      const back = from instanceof HTMLElement && from.isConnected && from !== document.body ? from : document.querySelector<HTMLElement>('[data-focus-home]')
      // only if focus was left behind by the dialog closing, not if something else took it
      requestAnimationFrame(() => {
        if (!document.activeElement || document.activeElement === document.body) back?.focus({ preventScroll: true })
      })
    }
  }, [on, trap])

  return ref
}

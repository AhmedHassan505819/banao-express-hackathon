import { useEffect, useRef } from 'react'

/** Close an overlay with Escape without also closing the memory underneath. */
export function useEscape(fn: () => void) {
  const ref = useRef(fn)
  ref.current = fn
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('.modal-backdrop.confirm')) return
      e.stopImmediatePropagation()
      e.preventDefault()
      ref.current()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
}

import { create } from 'zustand'

/**
 * How hard the renderer works. Phones and small or older machines start in `low`: fewer pixels,
 * lighter ambient occlusion and smaller shadow maps. Anything that can't keep its frame rate up
 * steps down to `low` on its own (see the PerformanceMonitor in App), and stays there.
 */
const phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820
const nav = navigator as Navigator & { deviceMemory?: number }
const weak = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4

export const useQuality = create<{ low: boolean; drop: () => void }>((set) => ({
  low: phone || weak,
  drop: () => set({ low: true }),
}))

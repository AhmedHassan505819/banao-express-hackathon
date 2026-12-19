import { Archive, Sparkle, BedDouble, BookHeart, Gift, Hourglass, Image, LampDesk, Library, Sofa, Sprout, type LucideIcon } from 'lucide-react'
import type { TemplateId } from '../house'
import type { MemoryKind } from '../memories'

export const KIND_ICON: Record<MemoryKind, LucideIcon> = {
  box: Gift,
  diary: BookHeart,
  capsule: Hourglass,
  frame: Image,
  jar: Sparkle,
}

export const TEMPLATE_ICON: Record<TemplateId, LucideIcon> = {
  bedroom: BedDouble,
  living: Sofa,
  attic: Archive,
  study: LampDesk,
  library: Library,
  sunroom: Sprout,
}

export type MochiPose = 'mochi' | 'mochi-wave' | 'mochi-peek' | 'mochi-sleep' | 'mochi-cheer' | 'mochi-heart'
/** Mochi, the house spirit, drawn in 2D for the interface. */
export const mascot = (pose: MochiPose) => `${import.meta.env.BASE_URL}mascot/${pose}.webp`

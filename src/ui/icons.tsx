import { Archive, Sparkle, BedDouble, BookHeart, Gift, Hourglass, Image, LampDesk, Library, Sofa, Sprout, type LucideIcon } from 'lucide-react'
import type { TemplateId } from '../house'
import type { MemoryKind } from '../memories'
import { petImage, usePet } from '../pet'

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
/** Your pet, for the interface. (The pose names are from the old house spirit; every pose is now the pet's portrait.) */
export const mascot = (_pose?: MochiPose) => petImage(usePet.getState().chosen)

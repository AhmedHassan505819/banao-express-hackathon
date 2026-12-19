import { Archive, BedDouble, BookHeart, Gift, Hourglass, Image, LampDesk, Library, Sofa, Sprout, type LucideIcon } from 'lucide-react'
import type { TemplateId } from '../house'
import type { MemoryKind } from '../memories'

export const KIND_ICON: Record<MemoryKind, LucideIcon> = {
  box: Gift,
  diary: BookHeart,
  capsule: Hourglass,
  frame: Image,
}

export const TEMPLATE_ICON: Record<TemplateId, LucideIcon> = {
  bedroom: BedDouble,
  living: Sofa,
  attic: Archive,
  study: LampDesk,
  library: Library,
  sunroom: Sprout,
}

export const mascot = (pose: 'magpie' | 'magpie-wave' | 'magpie-peek' | 'magpie-sleep' | 'magpie-cheer' | 'magpie-hug') =>
  `${import.meta.env.BASE_URL}mascot/${pose}.webp`

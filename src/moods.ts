import { CloudRain, Coffee, Heart, Moon, Sparkles, Sun, type LucideIcon } from 'lucide-react'

/** The stamps a diary page can carry (see ui/memory/DiaryBook). */
export const MOODS = {
  sunny: { label: 'Sunny', Icon: Sun, ink: '#d9822b' },
  cosy: { label: 'Cosy', Icon: Coffee, ink: '#a0623a' },
  rainy: { label: 'Rainy', Icon: CloudRain, ink: '#4f7fbf' },
  excited: { label: 'Excited', Icon: Sparkles, ink: '#d0487a' },
  tender: { label: 'Tender', Icon: Heart, ink: '#c2364f' },
  sleepy: { label: 'Sleepy', Icon: Moon, ink: '#6d5bb0' },
} satisfies Record<string, { label: string; Icon: LucideIcon; ink: string }>
export type MoodId = keyof typeof MOODS
export const isMood = (m?: string | null): m is MoodId => !!m && m in MOODS

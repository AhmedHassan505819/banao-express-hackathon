import { useAccess } from './a11y'
import { formatDate, isLocked, isSealed, KEEPSAKES, KIND_INFO, type Memory } from './memories'

/**
 * Reading a memory out loud with the voices the device already has. Only voices that run on the
 * device are used: some browsers also offer online ones, and those would send the words away.
 */
const synth = typeof speechSynthesis === 'undefined' ? null : speechSynthesis
synth?.getVoices() // the list arrives late in some browsers: ask early

const localVoice = () => {
  const mine = synth?.getVoices().filter((v) => v.localService) ?? []
  const lang = document.documentElement.lang || 'en'
  return mine.find((v) => v.default && v.lang.startsWith(lang)) ?? mine.find((v) => v.lang.startsWith(lang)) ?? mine[0]
}

export function hush() {
  synth?.cancel()
}

export function readAloud(words: string) {
  hush()
  const voice = localVoice()
  if (!synth || !voice) return
  const u = new SpeechSynthesisUtterance(words)
  u.voice = voice
  u.rate = 0.95
  synth.speak(u)
}

export function describe(m: Memory) {
  const open = `${KIND_INFO[m.kind].name}: ${m.title}.`
  if (m.vault) return `${open} It's locked.`
  if (isLocked(m)) return `${open} Sealed until ${formatDate(m.unlockAt!)}.`
  if (isSealed(m)) return `${open} It's ready to be opened.`
  if (!m.things.length) return `${open} It's empty.`
  return [
    open,
    ...m.things.map((t) => {
      const what = t.video ? 'A video' : t.audio ? 'A voice note' : t.photo ? 'A photo' : t.sticker ? KEEPSAKES[t.sticker] : 'A note'
      return `${what}, ${formatDate(t.at)}. ${t.text}`
    }),
  ].join(' ')
}

export const speakMemory = (m: Memory) => useAccess.getState().speak && readAloud(describe(m))

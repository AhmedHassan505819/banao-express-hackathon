import { get } from 'idb-keyval'
import type { Memory } from './memories'
import { useStore, type Saved } from './store'
import { randomId, safePath, VISIT } from './visit'

/**
 * A link that lets anyone walk through your house. It's a copy made when you share (share again
 * to update it; the link stays the same): rooms, memories and the photos, videos and voice notes
 * in them. Locked memories travel still encrypted, friend-lock secrets and burn-after-reading
 * letters never leave this browser.
 */

const KEY = 'memory-house-share'
interface Mine {
  id: string
  secret: string
  uploaded: string[]
}
const mine = (): Mine | null => JSON.parse(localStorage.getItem(KEY) ?? 'null')
export const shareUrl = (id: string) => `${location.origin}/?house=${id}`
export const existingShare = () => {
  const m = mine()
  return m ? shareUrl(m.id) : null
}

const MAX_FILE = 25 * 1024 * 1024
const MEDIA = /^(img|vid|aud):/

/** The house as a visitor gets it. */
function snapshot(): { data: Saved; files: string[] } {
  const s = useStore.getState()
  const files = new Set<string>()
  const memories: Record<string, Memory> = {}
  for (const m of Object.values(s.memories)) {
    if (!m.room) continue // whatever is being carried stays home
    const v = m.vault
    if (v?.kind === 'burn') {
      memories[m.id] = { ...m, things: [] }
      continue
    }
    if (v?.kind === 'friends') {
      const { secret: _secret, ...rest } = v // only the owner can ever open it
      memories[m.id] = { ...m, vault: { ...rest, secret: '' } }
      continue
    }
    if (v?.kind === 'riddle') v.blobs.forEach((b) => files.add(`sealed:${b}`)) // a visitor who knows the answer can open it
    for (const t of m.things) for (const id of [t.photo, t.video, t.audio]) if (id && MEDIA.test(id)) files.add(id)
    memories[m.id] = m
  }
  return { data: { profile: s.profile, room: s.room, rooms: s.rooms, memories, held: null }, files: [...files] }
}

/** Make or update the share link. `progress` hears how the uploads are going. */
export async function shareHouse(progress: (done: number, total: number) => void) {
  const { rpc, uploadShared } = await import('./cloud')
  const me: Mine = mine() ?? { id: randomId(10), secret: randomId(32), uploaded: [] }
  const { data, files } = snapshot()
  const todo = files.filter((f) => !me.uploaded.includes(f))
  let done = 0
  progress(0, todo.length)
  for (const id of todo) {
    const blob = await get<Blob>(id)
    if (blob && blob.size <= MAX_FILE) {
      await uploadShared(`${me.id}/${safePath(id)}`, blob)
      me.uploaded.push(id)
      localStorage.setItem(KEY, JSON.stringify(me))
    }
    progress(++done, todo.length)
  }
  const ok = await rpc<boolean>('save_share', { p_id: me.id, p_secret: me.secret, p_data: data })
  if (!ok) throw new Error('That link belongs to another house')
  localStorage.setItem(KEY, JSON.stringify(me))
  return shareUrl(me.id)
}

/** Open the shared house from the link (only in this tab; your own house is untouched). */
export async function loadVisit(): Promise<boolean> {
  if (!VISIT) return false
  const { rpc } = await import('./cloud')
  const data = await rpc<Saved | null>('get_share', { p_id: VISIT })
  if (!data?.rooms) return false
  useStore.getState().hydrate({ ...data, held: null })
  return true
}

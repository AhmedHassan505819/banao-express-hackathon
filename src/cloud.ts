import type { SupabaseClient, User } from '@supabase/supabase-js'
import { get as idbGet, set as idbSet } from 'idb-keyval'
import { create } from 'zustand'
import { useStore, type Saved } from './store'
import { confirmDialog } from './ui/Confirm'
import { safePath, VISIT } from './visit'

/**
 * Optional accounts. Without Supabase keys the house lives only in this browser, which is the
 * default for guests. Signed in, the house (and its photos, videos and voice notes) follows you
 * to any device. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, and run supabase/schema.sql.
 */

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const cloudEnabled = !!(URL_ && KEY)
/** Google sign-in needs its own OAuth app in Supabase; set VITE_SUPABASE_GOOGLE=on once it is switched on. */
export const googleEnabled = cloudEnabled && import.meta.env.VITE_SUPABASE_GOOGLE === 'on'
const BUCKET = 'memories'

let client: Promise<SupabaseClient> | null = null
const sb = () =>
  (client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(URL_!, KEY!, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } }),
  ))

export type SyncState = 'off' | 'saving' | 'saved' | 'error'
export const useAccount = create<{ user: { id: string; email: string; name: string } | null; sync: SyncState }>(() => ({ user: null, sync: 'off' }))

const toUser = (u: User) => ({
  id: u.id,
  email: u.email ?? '',
  name: (u.user_metadata?.full_name as string | undefined) ?? (u.user_metadata?.name as string | undefined) ?? (u.email ?? '').split('@')[0],
})

/** Call one of the server functions in supabase/locks-and-shares.sql (open to guests too). */
export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!cloudEnabled) throw new Error('The cloud is not set up')
  const s = await sb()
  const { data, error } = await s.rpc(fn, args)
  if (error) throw error
  return data as T
}

/** Put a file in the public bucket of shared houses (already there counts as done). */
export async function uploadShared(path: string, blob: Blob) {
  const s = await sb()
  const { error } = await s.storage.from('shared').upload(path, blob, { contentType: blob.type || 'application/octet-stream', upsert: false })
  if (error && !/exists|duplicate/i.test(error.message)) throw error
}

const sharedUrl = (id: string) => `${URL_}/storage/v1/object/public/shared/${VISIT}/${safePath(id)}`

let started = false
export async function initCloud() {
  // visiting someone else's house: never mix it into this person's own account
  if (!cloudEnabled || started || VISIT) return
  started = true
  const s = await sb()
  s.auth.onAuthStateChange((_event, session) => {
    const before = useAccount.getState().user?.id
    useAccount.setState({ user: session?.user ? toUser(session.user) : null, sync: session?.user ? useAccount.getState().sync : 'off' })
    if (session?.user && session.user.id !== before) void connect(session.user.id)
  })
}

export async function sendMagicLink(email: string) {
  const s = await sb()
  const { error } = await s.auth.signInWithOtp({ email, options: { emailRedirectTo: location.origin } })
  if (error) throw error
}

export async function signInWithGoogle() {
  const s = await sb()
  const { error } = await s.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })
  if (error) throw error
}

export async function signOut() {
  stopAutosave?.()
  const s = await sb()
  await s.auth.signOut()
  useAccount.setState({ user: null, sync: 'off' })
}

// ------------------------------------------------------------------ sync

const path = (uid: string, id: string) => `${uid}/${id.replace(':', '_')}`
const UPLOADED = 'memory-house-uploaded'
const uploaded = new Set<string>(JSON.parse(localStorage.getItem(UPLOADED) ?? '[]'))

function blobIds(data: Saved) {
  const ids = new Set<string>()
  for (const m of Object.values(data.memories)) {
    for (const t of m.things) for (const id of [t.photo, t.video, t.audio]) if (id && /^(img|vid|aud):/.test(id)) ids.add(id)
    // a locked memory's files travel as their encrypted copies
    if (m.vault && 'blobs' in m.vault) for (const b of m.vault.blobs) ids.add(`sealed:${b}`)
  }
  return ids
}

const saved = (): Saved => {
  const s = useStore.getState()
  return { profile: s.profile, room: s.room, rooms: s.rooms, memories: s.memories, held: null }
}

async function push(uid: string) {
  const s = await sb()
  const data = saved()
  if (!data.profile) return // the sample house and half-finished onboarding stay local
  useAccount.setState({ sync: 'saving' })
  try {
    for (const id of blobIds(data)) {
      const key = `${uid}/${id}`
      if (uploaded.has(key)) continue
      const blob = await idbGet<Blob>(id)
      if (!blob) continue
      const { error } = await s.storage.from(BUCKET).upload(path(uid, id), blob, { upsert: true, contentType: blob.type || undefined })
      if (error) throw error
      uploaded.add(key)
      localStorage.setItem(UPLOADED, JSON.stringify([...uploaded]))
    }
    const { error } = await s.from('houses').upsert({ user_id: uid, data, updated_at: new Date().toISOString() })
    if (error) throw error
    useAccount.setState({ sync: 'saved' })
  } catch (e) {
    console.warn('Could not save to the cloud', e)
    useAccount.setState({ sync: 'error' })
  }
}

/** Fetch a photo or recording this device doesn't have yet. */
export async function fetchRemoteBlob(id: string): Promise<Blob | null> {
  if (VISIT && cloudEnabled) {
    const r = await fetch(sharedUrl(id)).catch(() => null)
    return r?.ok ? await r.blob() : null
  }
  const user = useAccount.getState().user
  if (!cloudEnabled || !user) return null
  const s = await sb()
  const { data } = await s.storage.from(BUCKET).download(path(user.id, id))
  if (data) {
    await idbSet(id, data)
    uploaded.add(`${user.id}/${id}`)
  }
  return data ?? null
}

let stopAutosave: (() => void) | null = null

async function connect(uid: string) {
  const s = await sb()
  const { data: row } = await s.from('houses').select('data, updated_at').eq('user_id', uid).maybeSingle()
  const local = useStore.getState()
  const cloud = row?.data as Saved | undefined
  if (cloud?.profile) {
    const differs = !local.profile || JSON.stringify(cloud.rooms) !== JSON.stringify(local.rooms) || JSON.stringify(cloud.memories) !== JSON.stringify(local.memories)
    const useCloud =
      !local.profile ||
      !differs ||
      (await confirmDialog({
        title: `Open ${cloud.profile.houseName}?`,
        body: 'Your account already has a house saved. Open it here, or keep the house on this device and save it to your account instead.',
        yes: 'Open my saved house',
        no: 'Keep this one',
      }))
    if (useCloud) useStore.getState().hydrate(cloud)
    else await push(uid)
  } else await push(uid)
  useAccount.setState({ sync: 'saved' })

  stopAutosave?.()
  let timer = 0
  stopAutosave = useStore.subscribe((st, prev) => {
    if (st.rooms === prev.rooms && st.memories === prev.memories && st.profile === prev.profile) return
    clearTimeout(timer)
    timer = window.setTimeout(() => void push(uid), 2500)
  })
}

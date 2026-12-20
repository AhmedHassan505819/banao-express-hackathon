import { del, get, set } from 'idb-keyval'
import type { Memory, Thing, Vault } from './memories'
import { useStore } from './store'
import { randomId, VISIT } from './visit'

/**
 * Locks that really keep a memory shut. Its things (notes, and the ids of its photos, videos and
 * voice notes) are encrypted with AES-GCM in this browser, and each of those files is swapped for
 * an encrypted copy. Without the key there is nothing to read, not even in the browser's storage.
 *
 * - friends: the key is handed to the server, which only gives it back once enough friends have
 *   said yes through the link (supabase/locks-and-shares.sql).
 * - riddle: the key is made from the answer, so only someone who knows it can open it.
 */

const cloud = () => import('./cloud')

function b64(buf: ArrayBuffer | Uint8Array) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
const MEDIA = /^(img|vid|aud):/

function mediaIds(things: Thing[]) {
  const ids = new Set<string>()
  for (const t of things) for (const id of [t.photo, t.video, t.audio]) if (id && MEDIA.test(id)) ids.add(id)
  return [...ids]
}

async function encrypt(key: CryptoKey, data: BufferSource) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)
  return { iv, ct }
}

/** Encrypt a memory's things, and swap each of its files for an encrypted copy. */
async function seal(m: Memory, key: CryptoKey) {
  const blobs: string[] = []
  for (const id of mediaIds(m.things)) {
    const blob = (await get<Blob>(id)) ?? (await cloud().then((c) => c.fetchRemoteBlob(id)).catch(() => null))
    if (!blob) continue
    const { iv, ct } = await encrypt(key, await blob.arrayBuffer())
    // the type goes inside, so the file comes back as what it was
    await set(`sealed:${id}`, new Blob([iv, new TextEncoder().encode(blob.type.padEnd(40).slice(0, 40)), ct]))
    await del(id)
    blobs.push(id)
  }
  const { iv, ct } = await encrypt(key, new TextEncoder().encode(JSON.stringify(m.things)))
  return { cipher: b64(ct), iv: b64(iv), blobs }
}

/** Decrypt a locked memory's things and files. Throws if the key is wrong. */
async function unseal(v: Extract<Vault, { cipher: string }>, key: CryptoKey): Promise<Thing[]> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(v.iv) }, key, unb64(v.cipher))
  const things = JSON.parse(new TextDecoder().decode(plain)) as Thing[]
  for (const id of v.blobs) {
    const sealed = (await get<Blob>(`sealed:${id}`)) ?? (await cloud().then((c) => c.fetchRemoteBlob(`sealed:${id}`)).catch(() => null))
    if (!sealed) continue
    const bytes = new Uint8Array(await sealed.arrayBuffer())
    const type = new TextDecoder().decode(bytes.slice(12, 52)).trim()
    const body = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(52))
    await set(id, new Blob([body], { type }))
    await del(`sealed:${id}`)
  }
  return things
}

// ------------------------------------------------------------------ friends

export interface LockVote {
  name: string
  yes: boolean
  note: string
  at: string
}
export interface LockInfo {
  title: string
  owner: string
  question: string
  needed: number
  opened: boolean
  votes: LockVote[]
}
export const yesVotes = (info: LockInfo | null) => (info ? info.votes.filter((v) => v.yes).length : 0)

export const askUrl = (lockId: string) => `${location.origin}/?ask=${lockId}`

/** Lock a memory until `needed` friends say yes. Returns the link to send them. */
export async function lockWithFriends(id: string, needed: number, question: string) {
  const m = useStore.getState().memories[id]
  if (!m) throw new Error('That memory is gone')
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])
  const lockId = randomId(12)
  const secret = randomId(32)
  const owner = useStore.getState().profile?.name || 'Someone'
  // the server must have the key before anything here is encrypted, or it could never be opened
  const { rpc } = await cloud()
  await rpc('create_lock', {
    p_id: lockId,
    p_secret: secret,
    p_key: b64(await crypto.subtle.exportKey('raw', key)),
    p_title: m.title.slice(0, 80),
    p_owner: owner.slice(0, 40),
    p_question: question.slice(0, 160),
    p_needed: needed,
  })
  const sealed = await seal(m, key)
  useStore.getState().setVault(id, { kind: 'friends', lockId, secret, needed, question, ...sealed, at: Date.now() }, [])
  return askUrl(lockId)
}

export async function lockInfo(lockId: string) {
  const { rpc } = await cloud()
  return rpc<LockInfo | null>('lock_info', { p_id: lockId })
}

const VOTER = 'memory-house-voter'
function voterId() {
  let v = localStorage.getItem(VOTER)
  if (!v) localStorage.setItem(VOTER, (v = randomId(24)))
  return v
}

export async function vote(lockId: string, name: string, yes: boolean, note: string) {
  const { rpc } = await cloud()
  return rpc<LockInfo>('vote_lock', { p_id: lockId, p_voter: voterId(), p_name: name.trim().slice(0, 40) || 'A friend', p_yes: yes, p_note: note.trim().slice(0, 140) })
}

/** Open a friend lock: only works for its owner, and once enough friends have said yes. */
export async function openWithFriends(id: string): Promise<boolean> {
  const m = useStore.getState().memories[id]
  const v = m?.vault
  if (!m || v?.kind !== 'friends' || VISIT) return false
  const { rpc } = await cloud()
  const raw = await rpc<string | null>('open_lock', { p_id: v.lockId, p_secret: v.secret })
  if (!raw) return false
  const key = await crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['decrypt'])
  const things = await unseal(v, key)
  const info = await lockInfo(v.lockId).catch(() => null)
  useStore.getState().setVault(id, undefined, things, info?.votes.filter((x) => x.yes).map((x) => x.name) ?? [])
  return true
}

// ------------------------------------------------------------------ riddle

const normal = (answer: string) => answer.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

async function riddleKey(answer: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(normal(answer)), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210_000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/** Lock a memory behind a question only the right people can answer. */
export async function lockWithRiddle(id: string, question: string, answer: string) {
  const m = useStore.getState().memories[id]
  if (!m) throw new Error('That memory is gone')
  if (!normal(answer)) throw new Error('The answer needs at least one letter or number')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const sealed = await seal(m, await riddleKey(answer, salt))
  useStore.getState().setVault(id, { kind: 'riddle', question, salt: b64(salt), ...sealed, at: Date.now() }, [])
}

/** Try an answer. Capital letters, spaces and punctuation don't matter. */
export async function openWithRiddle(id: string, answer: string): Promise<boolean> {
  const m = useStore.getState().memories[id]
  const v = m?.vault
  if (!m || v?.kind !== 'riddle') return false
  try {
    const things = await unseal(v, await riddleKey(answer, unb64(v.salt)))
    useStore.getState().setVault(id, undefined, things)
    return true
  } catch {
    return false
  }
}

// ------------------------------------------------------------------ burn after reading

export function armBurn(id: string) {
  const m = useStore.getState().memories[id]
  if (m) useStore.getState().setVault(id, { kind: 'burn', at: Date.now() }, m.things)
}

/** The last reading is over: it goes up in flames. */
export function burnAway(id: string) {
  window.dispatchEvent(new CustomEvent('memory-burn'))
  window.setTimeout(() => useStore.getState().remove(id), 700)
}

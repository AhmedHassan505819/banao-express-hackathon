/**
 * Links into the site: `?house=<id>` visits someone's shared house (read-only, nothing of it is kept
 * in this browser's own house), `?ask=<id>` is a friend being asked to let a locked memory open.
 */
const q = new URLSearchParams(location.search)
const clean = (v: string | null) => (v && /^[A-Za-z0-9]{8,32}$/.test(v) ? v : null)
export const VISIT = clean(q.get('house'))
export const ASK = clean(q.get('ask'))

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
/** A random id from an unambiguous alphabet (no 0/O, 1/l/I). */
export function randomId(n: number) {
  const bytes = crypto.getRandomValues(new Uint8Array(n))
  return Array.from(bytes, (b) => ABC[b % ABC.length]).join('')
}
/** Storage paths can't hold colons. */
export const safePath = (id: string) => id.replace(/:/g, '_')

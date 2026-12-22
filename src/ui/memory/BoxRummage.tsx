import { Canvas } from '@react-three/fiber'
import { Plus, Vibrate } from 'lucide-react'
import { PCFShadowMap } from 'three'
import { Suspense, useCallback, useState } from 'react'
import { useCalm } from '../../a11y'
import { KEEPSAKES, shapeOf, type Memory, type Thing } from '../../memories'
import { useStore } from '../../store'
import { AddSheet, type NewThing } from './box/capture'
import { Lightbox } from './box/Lightbox'
import { BoxScene } from './box/scene'
import { MemoryStage } from './MemoryStage'
import './box.css'

const SHAPE = { polaroid: 'Photo', film: 'Video', cassette: 'Voice note', note: 'Note', sticker: 'Keepsake' } as const
/** What to call a thing in the list beside the 3D box (for keyboards and screen readers). */
const nameOf = (t: Thing) => {
  const what = t.sticker ? KEEPSAKES[t.sticker] : SHAPE[shapeOf(t)]
  return t.text ? `${what}: ${t.text.length > 48 ? `${t.text.slice(0, 48).trimEnd()}…` : t.text}` : what
}

/**
 * Opening a keepsake box: a real box of things you can rummage through by hand. Photos, films, tapes,
 * notes and keepsakes are drawn from what you put in, lie where they fell, and new ones drop in from above.
 */
export default function BoxRummage({ m }: { m: Memory }) {
  const [openedAt] = useState(() => Date.now())
  const [looking, setLooking] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [shake, setShake] = useState(0)
  const reduced = useCalm()

  const n = m.things.length
  const thing = looking ? m.things.find((t) => t.id === looking) : undefined
  const meta = n ? `${n} ${n === 1 ? 'thing' : 'things'} inside` : 'Empty'

  const onOpen = useCallback((id: string) => setLooking(id), [])
  const add = (t: NewThing) => {
    setAdding(false)
    // let the sheet get out of the way, then it falls in
    window.setTimeout(() => useStore.getState().addThing(m.id, t), reduced ? 0 : 180)
  }

  return (
    <MemoryStage m={m} meta={meta} wide>
      <div className="box-rummage">
        <Canvas
          className="box-canvas"
          flat
          shadows={{ type: PCFShadowMap }}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          camera={{ fov: 30, near: 0.05, far: 10, position: [0, 0.8, 0.6] }}
          style={{ touchAction: 'none' }}
        >
          <Suspense fallback={null}>
            <BoxScene m={m} openedAt={openedAt} shake={shake} reduced={reduced} onOpen={onOpen} />
          </Suspense>
        </Canvas>

        {n === 0 ? (
          <p className="box-empty">It's empty. Add a photo, a voice note or a little keepsake.</p>
        ) : (
          <p className="box-hint">Drag things to rummage. Tap one to look closer.</p>
        )}

        {n > 0 && (
          <ul className="box-list tab-reveal" aria-label="Things in the box">
            {m.things.map((t) => (
              <li key={t.id}>
                <button className="chip" onClick={() => setLooking(t.id)}>
                  {nameOf(t)}
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="box-actions">
          <button className="ghost" onClick={() => setShake((s) => s + 1)} disabled={!n}>
            <Vibrate size={16} strokeWidth={2.5} /> Shake
          </button>
          <button className={`box-add${n === 0 ? ' glow' : ''}`} onClick={() => setAdding(true)}>
            <Plus size={18} strokeWidth={3} /> Add to the box
          </button>
        </div>

        {thing && <Lightbox key={thing.id} m={m} t={thing} onClose={() => setLooking(null)} />}
        {adding && <AddSheet onAdd={add} onClose={() => setAdding(false)} />}
      </div>
    </MemoryStage>
  )
}

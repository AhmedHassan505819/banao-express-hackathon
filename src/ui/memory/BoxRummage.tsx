import { Canvas } from '@react-three/fiber'
import { Plus, Vibrate } from 'lucide-react'
import { PCFShadowMap } from 'three'
import { Suspense, useCallback, useEffect, useState } from 'react'
import type { Memory } from '../../memories'
import { useStore } from '../../store'
import { AddSheet, type NewThing } from './box/capture'
import { Lightbox } from './box/Lightbox'
import { BoxScene } from './box/scene'
import { MemoryStage } from './MemoryStage'
import './box.css'

function useMedia(query: string) {
  const [on, setOn] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const fn = () => setOn(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [query])
  return on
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
  const reduced = useMedia('(prefers-reduced-motion: reduce)')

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

import { ArrowLeft, Camera, Images, RotateCcw, Smile, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useDialog } from '../../a11y'
import { CameraShot, Option, type Facing } from './box/capture'
import { useEscape } from './box/useEscape'
import './box.css'

/** "Add a photo": take one, take a selfie, or pick one from the device. Used wherever a memory holds a single photo. */
export function PhotoSheet({ onPhoto, onClose }: { onPhoto: (file: File) => void; onClose: () => void }) {
  const [facing, setFacing] = useState<Facing | null>(null)
  const [shot, setShot] = useState<{ file: File; url: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useDialog<HTMLElement>()

  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot])

  const back = () => {
    setShot(null)
    setFacing(null)
  }
  useEscape(() => (facing ? back() : onClose()))

  const done = (file?: File) => {
    if (!file) return
    onPhoto(file)
    onClose()
  }
  const pick = () => input.current?.click()
  const title = !facing ? 'Add a photo' : facing === 'user' ? 'Take a selfie' : 'Take a photo'

  // On the stage itself: a turning page or a tilted frame would otherwise carry the sheet with it.
  return createPortal(
    <div className="box-sheet-back" onClick={onClose}>
      <section ref={dialog} className="box-sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <header className="box-sheet-head">
          {facing && (
            <button className="icon-btn" onClick={back} aria-label="Back">
              <ArrowLeft size={16} strokeWidth={2.5} />
            </button>
          )}
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} strokeWidth={2.5} />
          </button>
        </header>

        {!facing ? (
          <div className="box-options">
            <Option icon={<Camera size={22} />} title="Take a photo" sub="Snap it now" onClick={() => setFacing('environment')} />
            <Option icon={<Smile size={22} />} title="Take a selfie" sub="Turn the camera on you" onClick={() => setFacing('user')} />
            <Option wide icon={<Images size={22} />} title="Choose a photo" sub="From your device" onClick={pick} />
          </div>
        ) : shot ? (
          <>
            <div className="box-finder">
              <img src={shot.url} alt="The photo you just took" />
            </div>
            <div className="box-row">
              <button className="ghost" onClick={() => setShot(null)}>
                <RotateCcw size={16} /> Retake
              </button>
              <button className="box-drop" autoFocus onClick={() => done(shot.file)}>
                Use this photo
              </button>
            </div>
          </>
        ) : (
          <CameraShot
            facing={facing}
            onFlip={() => setFacing(facing === 'user' ? 'environment' : 'user')}
            onShot={(blob) => setShot({ file: new File([blob], 'photo.jpg', { type: 'image/jpeg' }), url: URL.createObjectURL(blob) })}
            onFallback={pick}
          />
        )}
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => (done(e.target.files?.[0]), (e.target.value = ''))} />
      </section>
    </div>,
    document.querySelector('.stage') ?? document.body,
  )
}

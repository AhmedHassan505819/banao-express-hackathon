import { Music, Volume2, VolumeX } from 'lucide-react'
import { useSound } from '../sound/engine'

/** Two small switches in the top bar: sound effects (and the room's ambience) and the music. */
export function SoundToggle() {
  const { sfx, music, setSfx, setMusic } = useSound()
  return (
    <div className="sound-toggle" role="group" aria-label="Sound">
      <button className="ghost icon" onClick={() => setSfx(!sfx)} aria-pressed={sfx} aria-label={sfx ? 'Mute sounds' : 'Turn sounds on'} title={sfx ? 'Mute sounds' : 'Turn sounds on'}>
        {sfx ? <Volume2 size={16} strokeWidth={2.25} aria-hidden /> : <VolumeX size={16} strokeWidth={2.25} aria-hidden />}
      </button>
      <button className={`ghost icon${music ? '' : ' off'}`} onClick={() => setMusic(!music)} aria-pressed={music} aria-label={music ? 'Turn music off' : 'Turn music on'} title={music ? 'Turn music off' : 'Turn music on'}>
        <Music size={16} strokeWidth={2.25} aria-hidden />
      </button>
    </div>
  )
}

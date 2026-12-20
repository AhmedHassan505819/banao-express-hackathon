import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PALETTES, TEMPLATE_IDS, TEMPLATES, WALLPAPERS, type PaletteId, type TemplateId, type Wallpaper } from '../house'
import { useStore, type FirstRoom } from '../store'
import { petImage, PETS, usePet, type PetKind } from '../pet'
import { TEMPLATE_ICON } from './icons'
import { useDrift } from './Landing'

type Step = 'name' | 'house' | 'pet' | 'room'
const STEPS: Step[] = ['name', 'house', 'pet', 'room']

/**
 * Moving in: your name, what the house is called, who moves in with you, and which room comes first.
 * The room behind changes as you choose, so you see it before you move in.
 */
export function Onboarding({ loading, progress, initialName = '', onBack, onDone }: { loading: boolean; progress: number; initialName?: string; onBack: () => void; onDone: () => void }) {
  // a name typed on the landing page skips straight to naming the house
  const [step, setStep] = useState<Step>(initialName.trim() ? 'house' : 'name')
  const [name, setName] = useState(initialName || (useStore.getState().profile?.name ?? ''))
  const [houseName, setHouseName] = useState(initialName.trim() ? `${initialName.trim()}'s house` : '')
  const [first, setFirst] = useState<FirstRoom>({ template: 'bedroom', palette: TEMPLATES.bedroom.palette, wallpaper: TEMPLATES.bedroom.wallpaper })
  const input = useRef<HTMLInputElement>(null)
  const pet = usePet((s) => s.chosen)
  useDrift(true)

  useEffect(() => input.current?.focus(), [step])
  // show the room being chosen, live, behind the card
  useEffect(() => {
    if (step === 'room') useStore.getState().previewRoom(first)
  }, [step, first])

  const trimmed = name.trim()
  const defaultHouse = trimmed ? `${trimmed}'s house` : 'My house'
  const i = STEPS.indexOf(step)
  const next = () => {
    if (step === 'name') {
      if (!houseName) setHouseName(defaultHouse)
      setStep('house')
    } else if (step === 'house') setStep('pet')
    else if (step === 'pet') setStep('room')
    else {
      useStore.getState().moveIn({ name: trimmed, houseName: houseName.trim() || defaultHouse }, first)
      onDone()
    }
  }
  const back = () => (i === 0 ? onBack() : setStep(STEPS[i - 1]))

  const pickTemplate = (t: TemplateId) => setFirst({ template: t, palette: TEMPLATES[t].palette, wallpaper: TEMPLATES[t].wallpaper })

  const say: Record<Step, string> = {
    name: 'Welcome home! What should we call you?',
    house: `Nice to meet you${trimmed ? `, ${trimmed}` : ''}. Every house needs a name.`,
    pet: `Who's moving in with you? ${PETS[pet].name} can't wait. You can swap later from their menu.`,
    room: `Pick the room you'll walk into first. ${PETS[pet].name} will find two more, and you can add others later.`,
  }

  return (
    <div className={`onboard step-${step}`}>
      <form
        className="ob-card"
        onSubmit={(e) => {
          e.preventDefault()
          if (step !== 'room' || !loading) next()
        }}
      >
        <div className="ob-progress" aria-label={`Step ${i + 1} of ${STEPS.length}`}>
          {STEPS.map((s, k) => (
            <span key={s} className={k <= i ? 'on' : ''} />
          ))}
        </div>

        <div className="ob-say">
          <img src={petImage(pet)} alt="" key={pet} />
          <p className="ob-bubble">{say[step]}</p>
        </div>

        {step === 'name' && (
          <label className="field">
            <span>Your name</span>
            <input ref={input} value={name} maxLength={30} autoComplete="given-name" placeholder="Your first name" onChange={(e) => setName(e.target.value)} />
          </label>
        )}

        {step === 'house' && (
          <label className="field">
            <span>House name</span>
            <input ref={input} value={houseName} maxLength={40} placeholder={defaultHouse} onChange={(e) => setHouseName(e.target.value)} />
          </label>
        )}

        {step === 'pet' && (
          <div className="ob-pets" role="radiogroup" aria-label="Your pet">
            {(Object.keys(PETS) as PetKind[]).map((k) => (
              <button type="button" key={k} role="radio" aria-checked={pet === k} className={`ob-pet${pet === k ? ' on' : ''}`} onClick={() => usePet.getState().choose(k)}>
                <img src={petImage(k)} alt="" />
                <b>{PETS[k].name}</b>
                <small>{k === 'dango' ? 'A puppy who lives for fetch' : 'A kitten who owns the sunbeam'}</small>
              </button>
            ))}
          </div>
        )}

        {step === 'room' && (
          <div className="ob-room">
            <div className="ob-templates" role="radiogroup" aria-label="First room">
              {TEMPLATE_IDS.map((t) => {
                const Icon = TEMPLATE_ICON[t]
                return (
                  <button
                    type="button"
                    key={t}
                    role="radio"
                    aria-checked={first.template === t}
                    className={`ob-template${first.template === t ? ' on' : ''}`}
                    onClick={() => pickTemplate(t)}
                  >
                    <Icon size={20} strokeWidth={2} aria-hidden />
                    <b>{TEMPLATES[t].name}</b>
                    <small>{TEMPLATES[t].blurb}</small>
                  </button>
                )
              })}
            </div>
            <div className="ob-look">
              <div className="swatches" role="radiogroup" aria-label="Colours">
                {(Object.keys(PALETTES) as PaletteId[]).map((p) => (
                  <button
                    type="button"
                    key={p}
                    role="radio"
                    aria-checked={first.palette === p}
                    aria-label={PALETTES[p].name}
                    className={first.palette === p ? 'on' : ''}
                    style={{ background: `linear-gradient(135deg, ${PALETTES[p].wall} 50%, ${PALETTES[p].accent} 50%)` }}
                    onClick={() => setFirst({ ...first, palette: p })}
                  />
                ))}
              </div>
              <div className="chips" role="radiogroup" aria-label="Wallpaper">
                {(Object.keys(WALLPAPERS) as Wallpaper[]).map((w) => (
                  <button type="button" key={w} role="radio" aria-checked={first.wallpaper === w} className={first.wallpaper === w ? 'on' : ''} onClick={() => setFirst({ ...first, wallpaper: w })}>
                    {WALLPAPERS[w]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="ob-actions">
          <button type="button" className="ghost" onClick={back}>
            <ArrowLeft size={16} strokeWidth={2.5} aria-hidden /> Back
          </button>
          <button type="submit" disabled={(step === 'name' && !trimmed) || (step === 'room' && loading)}>
            {step === 'room' ? (loading ? `Unpacking… ${Math.round(progress)}%` : 'Move in') : 'Next'}
            {!(step === 'room' && loading) && <ArrowRight size={16} strokeWidth={2.5} aria-hidden />}
          </button>
        </div>
      </form>
    </div>
  )
}

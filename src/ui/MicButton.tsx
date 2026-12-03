import { MicIcon } from './icons'
import type { MicButtonProps } from './speech.model'

/** Starts or stops listening; draws nothing where the device cannot. */
export function MicButton({ speech }: Readonly<MicButtonProps>) {
  if (!speech.supported) return null
  return (
    <button
      type="button"
      className={speech.listening ? 'icon-button listening' : 'icon-button'}
      aria-label={speech.listening ? 'Stop listening' : 'Speak'}
      onClick={speech.listening ? speech.stop : speech.start}
    >
      <MicIcon />
    </button>
  )
}

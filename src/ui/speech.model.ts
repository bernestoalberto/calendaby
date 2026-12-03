/** What a screen needs to offer talking instead of typing. */
export interface SpeechControl {
  supported: boolean
  listening: boolean
  start: () => void
  stop: () => void
}

export interface MicButtonProps {
  speech: SpeechControl
}

import type { SpeechGate } from './speechGate.model'

/** Stop keeps the final result; only cancel discards it. */
export function createSpeechGate(): SpeechGate {
  let wanted = false
  return {
    start: () => {
      wanted = true
    },
    stop: () => undefined,
    cancel: () => {
      wanted = false
    },
    accepts: () => wanted,
  }
}

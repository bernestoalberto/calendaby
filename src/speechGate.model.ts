/** Decides whether a recognizer result reaches the caller. */
export interface SpeechGate {
  /** Listening began: results are wanted. */
  start(): void
  /** The parent tapped to finish: the final result still arrives. */
  stop(): void
  /** The text is no longer wanted (unmount, draft closed): late results are dropped. */
  cancel(): void
  accepts(): boolean
}

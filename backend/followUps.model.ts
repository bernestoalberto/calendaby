/** How often a suggested follow-up repeats; the client turns it into a reminder or a task. */
type FollowUpRepeat = 'once' | 'daily'

/** One action a visit note states, proposed to the parent for review. Never added without their tap. */
export interface FollowUp {
  text: string
  /** YYYY-MM-DD, only when the note states the day. */
  date?: string
  /** HH:MM (24 h), only when the note states the time. */
  time?: string
  repeat: FollowUpRepeat
}

/** Reads a visit note and proposes follow-ups. Injected so tests never call a model. */
export type FollowUpSuggester = (note: string, now: string) => Promise<FollowUp[]>

/** One model call: system prompt and user prompt in, raw reply text out. Injected so tests never call a model. */
export type Complete = (system: string, prompt: string) => Promise<string>

/** Hands out the signed-in user's session token, or null when signed out. */
export type TokenSource = () => Promise<string | null>

/** A follow-up the server proposes from a visit note; mirrors backend/followUps.model.ts. */
export interface FollowUp {
  text: string
  /** YYYY-MM-DD, only when the note states the day. */
  date?: string
  /** HH:MM (24 h), only when the note states the time. */
  time?: string
  repeat: 'once' | 'daily'
}

/** Returns the Clerk user id for a valid session token, or null. */
export type Verifier = (token: string) => Promise<string | null>

export interface AuthDeps {
  /** Defaults to Boolean(process.env.VERCEL). */
  isVercel?: boolean
}

export interface AuthResult {
  userId: string | null
}

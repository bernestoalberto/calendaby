/** Returns the Clerk user id for a valid session token, or null. */
export type Verifier = (token: string) => Promise<string | null>

export interface AuthDeps {
  /** Defaults to Boolean(process.env.VERCEL). */
  isVercel?: boolean
}

export interface AuthResult {
  userId: string | null
}

/** The part of the Clerk client that checks OAuth access tokens. */
export interface OAuthTokenChecker {
  idPOAuthAccessToken: {
    verify: (token: string) => Promise<{ clientId: string; subject: string; revoked: boolean; expired: boolean }>
  }
}

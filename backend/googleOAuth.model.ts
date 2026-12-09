export interface GoogleOAuthConfig {
  clientId: string
  clientSecret?: string
}

export interface ExchangedGoogleToken {
  accessToken: string
  refreshToken: string
  scopes: string
  email: string
}

export interface ExchangeCodeParams {
  code: string
  codeVerifier: string
  redirectUri: string
}

export interface GoogleTokenOptions {
  shared?: () => Promise<{
    getGoogleToken: (userId: string) => Promise<{ refreshToken: string; scopes: string; email: string } | undefined>
    deleteGoogleToken: (userId: string) => Promise<void>
  }>
  oauthConfig?: GoogleOAuthConfig
  fetchImpl?: typeof fetch
}

/** A Google problem the parent can fix; the message is safe to show them. Anything else stays a generic failure. */
export class GoogleError extends Error {}

/** Thrown when Google rejects a stored refresh token (revoked or expired). */
export class InvalidGoogleGrantError extends GoogleError {}

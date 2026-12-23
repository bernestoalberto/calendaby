export interface PendingOAuth {
  codeVerifier: string
  state: string
}

export interface GoogleConnectionResult {
  connected: boolean
  email?: string
  scopes: string[]
}

/** Where Connect Gmail was tapped: the Visits screen or the Account card. */
export type GoogleReturn = 'calendar' | 'account'

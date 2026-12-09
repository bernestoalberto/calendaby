export interface PendingOAuth {
  codeVerifier: string
  state: string
}

export interface GoogleConnectionResult {
  connected: boolean
  email?: string
  scopes: string[]
}

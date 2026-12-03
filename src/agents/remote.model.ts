/** Hands out the signed-in user's session token, or null when signed out. */
export type TokenSource = () => Promise<string | null>

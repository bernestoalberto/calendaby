const STORAGE_KEY = 'calendaby.deviceToken'
const TOKEN_PATTERN = /^dev_[0-9a-f]{64}$/
const TOKEN_BYTES = 32

let memoryToken: string | undefined

function generateDeviceToken(): string {
  const bytes = new Uint8Array(TOKEN_BYTES)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `dev_${hex}`
}

function readStored(): string | undefined {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw && TOKEN_PATTERN.test(raw) ? raw : undefined
  } catch {
    // Blocked storage: fall back to the in-memory token for this session.
    return undefined
  }
}

function writeStored(token: string | undefined): void {
  try {
    if (token) localStorage.setItem(STORAGE_KEY, token)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Blocked storage: keep the token only in memory.
  }
}

/** Returns a persistent per-install bearer token for Android household sync without Clerk sign-in. */
export function getOrCreateDeviceToken(): string {
  if (memoryToken && TOKEN_PATTERN.test(memoryToken)) return memoryToken
  const existing = readStored()
  if (existing) {
    memoryToken = existing
    return existing
  }
  const created = generateDeviceToken()
  memoryToken = created
  writeStored(created)
  return created
}

/** Clears the device token when all user data is deleted. */
export function clearDeviceToken(): void {
  memoryToken = undefined
  writeStored(undefined)
}

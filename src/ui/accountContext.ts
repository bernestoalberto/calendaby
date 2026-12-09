import { Capacitor } from '@capacitor/core'
import { createContext, useContext } from 'react'

interface AccountInfo {
  signedIn?: boolean
  /** True when the device can use household sharing/sync (Clerk sign-in, or Android device token). */
  householdReady?: boolean
  /** True when Clerk already holds the Gmail read-only scope for this user. */
  hasGmail?: boolean
  /** Prompts the user to grant Gmail & Calendar access (Clerk reauth on web, system browser PKCE on native). */
  connectGoogle?: () => Promise<void>
  /** First name from the signed-in account; undefined when signed out or sign-in is not configured. */
  name?: string
  email?: string
}

export const AccountContext = createContext<AccountInfo>({})

export function useAccount(): AccountInfo {
  return useContext(AccountContext)
}

/** Sign-in is enabled on web when configured, and disabled on Android. */
export function clerkPublishableKey(options?: { key?: string; platform?: string }): string | undefined {
  const platform = options?.platform ?? Capacitor.getPlatform()
  if (platform === 'android') return undefined
  const key = options && 'key' in options ? options.key : (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)
  return key || undefined
}

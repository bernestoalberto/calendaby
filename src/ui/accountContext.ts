import { Capacitor } from '@capacitor/core'
import { createContext, useContext } from 'react'
import { nativeSignInConfig } from '../nativeSignIn'
import type { NativeSignInConfig } from '../nativeSignIn.model'
import type { GoogleReturn } from '../googleConnect.model'

interface AccountInfo {
  signedIn?: boolean
  /** Identifies the signed-in account; undefined when signed out or not known. */
  accountId?: string
  /** True when the device can use household sharing/sync (signed in with Clerk). */
  householdReady?: boolean
  /** True when Clerk already holds the Gmail read-only scope for this user. */
  hasGmail?: boolean
  /** Prompts the user to grant Gmail & Calendar access (Clerk reauth on web, system browser PKCE on native). */
  connectGoogle?: (returnTo?: GoogleReturn) => Promise<void>
  /** The Google account Gmail and Calendar are read from, when it is known and connected. */
  gmailEmail?: string
  /** Why the last Connect Gmail failed. */
  gmailError?: string
  gmailBusy?: boolean
  /** First name from the signed-in account; undefined when signed out or sign-in is not configured. */
  name?: string
  email?: string
  /** Android only: opens sign-in in the system browser. Set while signed out. */
  signIn?: () => void
  /** Android only: signs this phone out. The web uses Clerk's UserButton instead. */
  signOut?: () => void
}

export const AccountContext = createContext<AccountInfo>({})

export function useAccount(): AccountInfo {
  return useContext(AccountContext)
}

/** Clerk's web sign-in, when configured. Android signs in through the system browser instead (nativeClerkConfig). */
export function clerkPublishableKey(options?: { key?: string; platform?: string }): string | undefined {
  const platform = options?.platform ?? Capacitor.getPlatform()
  if (platform === 'android') return undefined
  const key = options && 'key' in options ? options.key : (import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined)
  return key || undefined
}

/** Android sign-in through Clerk OAuth, when both the publishable key and the Android client id are set. */
export function nativeClerkConfig(): NativeSignInConfig | undefined {
  if (Capacitor.getPlatform() !== 'android') return undefined
  return nativeSignInConfig(
    import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined,
    import.meta.env.VITE_CLERK_ANDROID_CLIENT_ID as string | undefined,
  )
}

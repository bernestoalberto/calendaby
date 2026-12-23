import { Capacitor } from '@capacitor/core'
import { Show, SignIn, useAuth, useUser } from '@clerk/react'
import { useEffect, useState, type ReactNode } from 'react'
import { setAgentTokenSource } from '../agents/remote'
import { CALENDAR_READONLY_SCOPE, GMAIL_READONLY_SCOPE, rememberGoogleReturn, startNativeGoogleOAuth } from '../googleConnect'
import type { GoogleReturn } from '../googleConnect.model'
import { cancelVisitAlerts } from '../notifications'
import { AccountContext } from './accountContext'

// Clerk loads from the network; after this long, say so instead of spinning forever.
const SLOW_MS = 4000

export function AuthGate({ children }: Readonly<{ children: ReactNode }>) {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { user } = useUser()
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    setAgentTokenSource(() => getToken())
    return () => setAgentTokenSource(undefined)
  }, [getToken])

  useEffect(() => {
    if (isLoaded && !isSignedIn) void cancelVisitAlerts()
  }, [isLoaded, isSignedIn])

  useEffect(() => {
    if (isLoaded) return
    const id = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(id)
  }, [isLoaded])

  if (!isLoaded) {
    return (
      <main className="center">
        <p>Loading…</p>
        {slow && (
          <>
            <p className="muted">Can&apos;t reach sign-in. Check your connection.</p>
            <button type="button" className="pill quiet" onClick={() => location.reload()}>
              Try again
            </button>
          </>
        )}
      </main>
    )
  }
  const googleAccount = user?.externalAccounts.find((a) => a.provider === 'google')
  const approved = new Set((googleAccount?.approvedScopes ?? '').split(/\s+/).filter(Boolean))
  const hasGmail = approved.has(GMAIL_READONLY_SCOPE)

  async function connectGoogle(returnTo: GoogleReturn = 'calendar') {
    if (Capacitor.isNativePlatform()) {
      await startNativeGoogleOAuth()
      return
    }
    const scopes = [GMAIL_READONLY_SCOPE, CALENDAR_READONLY_SCOPE]
    const redirectUrl = window.location.href
    if (googleAccount) {
      const updated = await googleAccount.reauthorize({
        additionalScopes: scopes,
        redirectUrl,
        oidcPrompt: 'consent',
      })
      const url = updated.verification?.externalVerificationRedirectURL
      if (url) {
        rememberGoogleReturn(returnTo)
        window.location.assign(url)
      }
      return
    }
    if (!user) return
    const created = await user.createExternalAccount({
      strategy: 'oauth_google',
      additionalScopes: scopes,
      redirectUrl,
      oidcPrompt: 'consent',
    })
    const url = created.verification?.externalVerificationRedirectURL
    if (url) {
      rememberGoogleReturn(returnTo)
      window.location.assign(url)
    }
  }

  return (
    <>
      <Show when="signed-out">
        <main className="center auth">
          <h1>Calendaby</h1>
          <p className="muted">Sign in or create an account to keep your baby&apos;s day straight.</p>
          <SignIn routing="hash" />
        </main>
      </Show>
      <Show when="signed-in">
        <AccountContext
          value={{
            signedIn: true,
            accountId: user?.id,
            householdReady: true,
            hasGmail,
            connectGoogle,
            name: user?.firstName ?? undefined,
            email: user?.primaryEmailAddress?.emailAddress,
          }}
        >
          {children}
        </AccountContext>
      </Show>
    </>
  )
}

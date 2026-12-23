import { Browser } from '@capacitor/browser'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { setAgentTokenSource } from '../agents/remote'
import { onAppUrlOpen } from '../appUrlOpen'
import { startNativeGoogleOAuth } from '../googleConnect'
import {
  currentNativeSession,
  finishNativeSignIn,
  isSignInCallback,
  nativeAccessToken,
  nativeAccountId,
  signOutNative,
  startNativeSignIn,
  subscribeNativeSession,
} from '../nativeSignIn'
import type { NativeSignInConfig } from '../nativeSignIn.model'
import { cancelVisitAlerts } from '../notifications'
import { AccountContext } from './accountContext'

const SKIPPED_KEY = 'calendaby.signInSkipped'

/** Android sign-in: Clerk's page opens in the system browser (Google refuses sign-in inside the app's web view) and returns by deep link. */
export function NativeAuthGate({ config, children }: Readonly<{ config: NativeSignInConfig; children: ReactNode }>) {
  const session = useSyncExternalStore(subscribeNativeSession, currentNativeSession)
  const [skipped, setSkipped] = useState(() => localStorage.getItem(SKIPPED_KEY) === '1')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    setAgentTokenSource(() => nativeAccessToken(config))
    return () => setAgentTokenSource(undefined)
  }, [config])

  useEffect(
    () =>
      onAppUrlOpen((url) => {
        if (!isSignInCallback(url)) return
        void Browser.close().catch(() => undefined)
        setBusy(true)
        finishNativeSignIn(config, url)
          .then(() => setError(undefined))
          .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.'))
          .finally(() => setBusy(false))
      }),
    [config],
  )

  // Signing out, a refused refresh and an app opened signed out all end here, with or without the sign-in screen.
  const signedOut = session === undefined
  useEffect(() => {
    if (signedOut) void cancelVisitAlerts()
  }, [signedOut])

  function signIn() {
    setError(undefined)
    startNativeSignIn(config).catch(() => setError('Could not open sign-in. Please try again.'))
  }

  function skip() {
    localStorage.setItem(SKIPPED_KEY, '1')
    setSkipped(true)
  }

  if (session) {
    return (
      <AccountContext
        value={{
          signedIn: true,
          accountId: nativeAccountId(session),
          householdReady: true,
          connectGoogle: () => startNativeGoogleOAuth(),
          name: session.name,
          email: session.email,
          signOut: () => void signOutNative(config),
        }}
      >
        {children}
      </AccountContext>
    )
  }
  if (skipped) return <AccountContext value={{ signIn }}>{children}</AccountContext>
  return (
    <main className="center auth">
      <h1>Calendaby</h1>
      <p className="muted">Sign in to share your baby&apos;s log with your family and keep both phones in step.</p>
      <button type="button" className="pill" onClick={signIn} disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      <button type="button" className="pill quiet" onClick={skip}>
        Continue without signing in
      </button>
      {error && (
        <p className="muted" role="alert">
          {error}
        </p>
      )}
    </main>
  )
}

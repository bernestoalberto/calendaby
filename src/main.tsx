import { ClerkProvider } from '@clerk/react'
import { Analytics } from '@vercel/analytics/react'
import { initBotId } from 'botid/client/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setAgentTokenSource } from './agents/remote.ts'
import { analyticsAvailable } from './analytics.ts'
import { getOrCreateDeviceToken } from './deviceToken.ts'
import { startNativeGoogleOAuth } from './googleConnect.ts'
import { isAndroidNative } from './platform.ts'
import { AccountContext, clerkPublishableKey } from './ui/accountContext.ts'
import { AuthGate } from './ui/AuthGate.tsx'
import { capturePendingJoin } from './pendingJoin.ts'
import { setUpServiceWorker } from './pwa.ts'

// With a Clerk key (on web) the app requires sign-in; on Android it uses a per-install device token for household sync.
const clerkKey = clerkPublishableKey()
const androidDeviceAuth = !clerkKey && isAndroidNative()
if (androidDeviceAuth) setAgentTokenSource(() => Promise.resolve(getOrCreateDeviceToken()))

capturePendingJoin()
void setUpServiceWorker()
initBotId({
  protect: [
    { path: '/api/agent', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/backend/*', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
  ],
})

function renderRoot() {
  if (clerkKey) {
    return (
      <ClerkProvider publishableKey={clerkKey} afterSignOutUrl="/">
        <AuthGate>
          <App />
        </AuthGate>
      </ClerkProvider>
    )
  }
  if (androidDeviceAuth) {
    return (
      <AccountContext value={{ householdReady: true, connectGoogle: startNativeGoogleOAuth }}>
        <App />
      </AccountContext>
    )
  }
  return <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {renderRoot()}
    {analyticsAvailable && <Analytics />}
  </StrictMode>,
)

import { ClerkProvider } from '@clerk/react'
import { Analytics } from '@vercel/analytics/react'
import { initBotId } from 'botid/client/core'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { analyticsAvailable } from './analytics.ts'
import { clerkPublishableKey, nativeClerkConfig } from './ui/accountContext.ts'
import { AuthGate } from './ui/AuthGate.tsx'
import { NativeAuthGate } from './ui/NativeAuthGate.tsx'
import { capturePendingJoin } from './pendingJoin.ts'
import { setUpServiceWorker } from './pwa.ts'

// With a Clerk key the web app requires sign-in; Android signs in through the system browser and may skip it.
const clerkKey = clerkPublishableKey()
const nativeConfig = nativeClerkConfig()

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
  if (nativeConfig) {
    return (
      <NativeAuthGate config={nativeConfig}>
        <App />
      </NativeAuthGate>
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

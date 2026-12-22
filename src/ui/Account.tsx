import { UserButton } from '@clerk/react'
import { Badge } from './controls'
import { useAccount } from './accountContext'

/** Only rendered when Clerk is configured. On the web it sits inside ClerkProvider; Android passes signIn or signOut. */
export function Account() {
  const { signedIn, name, email, hasGmail, connectGoogle, signIn, signOut } = useAccount()
  if (!signedIn) {
    return (
      <section className="card">
        <div className="card-head">
          <h3>Account</h3>
        </div>
        <p className="muted">Sign in to share the log with your family, sync this phone and find visits in Gmail.</p>
        <div className="card-foot">
          <button type="button" className="pill" onClick={signIn}>
            Sign in
          </button>
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      <div className="card-head">
        <h3>Account</h3>
        <Badge tone="sage">Signed in</Badge>
      </div>
      <p className="muted">
        {name ? `Signed in as ${name}` : 'Signed in'}
        {email ? ` (${email})` : ''}. Gmail appointments, calendar and the assistant use this Google account.
      </p>
      <div className="card-foot">
        {signOut ? (
          <button type="button" className="pill quiet" onClick={signOut}>
            Sign out
          </button>
        ) : (
          <UserButton />
        )}
        {!hasGmail && connectGoogle && (
          <button type="button" className="pill quiet" onClick={() => void connectGoogle()}>
            Connect Gmail
          </button>
        )}
      </div>
    </section>
  )
}

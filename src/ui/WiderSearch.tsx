import { useEffect, useRef, useState } from 'react'
import { gmailConsentApi } from '../agents/gmailConsentApi'
import { widerSearchSession } from './widerSearchSession'
import type { WiderSearchProps, WiderSearchSession, WiderSearchState } from './widerSearch.model'
import { ConsentSheet, WiderSearchCard } from './WiderSearchCard'

const CHECKING: WiderSearchState = { busy: true }

/** Turns the wider Gmail search on, after the consent text, and off. Key it by account so nothing carries over. */
export function WiderSearch({ onGranted }: Readonly<WiderSearchProps>) {
  const [state, setState] = useState(CHECKING)
  const [asking, setAsking] = useState(false)
  const session = useRef<WiderSearchSession>(undefined)

  useEffect(() => {
    const current = widerSearchSession(gmailConsentApi(), setState)
    session.current = current
    void current.load()
    return current.stop
  }, [])

  async function accept() {
    setAsking(false)
    if (await session.current?.grant()) onGranted()
  }

  return (
    <>
      <WiderSearchCard
        state={state}
        onTurnOn={() => setAsking(true)}
        onTurnOff={() => void session.current?.revoke()}
        onRetry={() => void session.current?.load()}
      />
      {asking && <ConsentSheet onAccept={() => void accept()} onClose={() => setAsking(false)} />}
    </>
  )
}

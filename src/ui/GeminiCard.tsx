import { useEffect, useRef, useState } from 'react'
import { GEMINI_DISCONNECT, GEMINI_LIMITS, GEMINI_STEPS } from '../knowledge/geminiGuide'
import { copyGeminiAddress, GEMINI_ADDRESS, GEMINI_EXAMPLES } from './geminiGuide'

const MESSAGE_MS = 2000

/** How to connect Gemini to Calendaby. */
export function GeminiCard() {
  const [message, setMessage] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  async function copy() {
    clearTimeout(timer.current)
    // Emptied first, so a second copy is announced again.
    setMessage('')
    const result = await copyGeminiAddress()
    requestAnimationFrame(() => {
      clearTimeout(timer.current)
      setMessage(result)
      timer.current = setTimeout(() => setMessage(''), MESSAGE_MS)
    })
  }

  return (
    <>
      <p className="muted">Log and ask about your baby from Gemini. Connect it once with this address.</p>
      <code className="gemini-address">{GEMINI_ADDRESS}</code>
      <div className="card-foot">
        <button type="button" className="pill primary" onClick={() => void copy()}>Copy address</button>
        <output className="muted">{message}</output>
      </div>
      <ol className="gemini-list">
        {GEMINI_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>Things you can say:</p>
      <ul className="gemini-list">
        {GEMINI_EXAMPLES.map((example) => (
          <li key={example}>{example}</li>
        ))}
      </ul>
      <p className="muted">{GEMINI_LIMITS}</p>
      <p className="muted">{GEMINI_DISCONNECT}</p>
    </>
  )
}

import type { SubmitEvent } from 'react'
import { checkedLogText, SAY_IT_FORM_TOOL, type AgentSubmitEvent } from '../webmcp'
import { SendIcon, SparkIcon } from './icons'
import { MicButton } from './MicButton'
import { useSection } from './themeContext'
import type { SayItProps } from './today.model'

export function SayItCard({ text, onText, onSubmitText, onAssistantText, speech }: Readonly<SayItProps>) {
  const sec = useSection('composer')

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const sent = e.nativeEvent as AgentSubmitEvent
    if (sent.agentInvoked && sent.respondWith) {
      // The parent pressed Log it after the assistant filled the box; the assistant is told what happened.
      const form = e.currentTarget
      const outcome = Promise.resolve(new FormData(form).get('text')).then((sentence) => checkedLogText({ text: sentence })).then(onAssistantText)
      sent.respondWith(outcome)
      // A failure reaches the assistant through `outcome`; the box keeps the sentence so the parent can fix it.
      void outcome.then(() => onText(''), () => undefined)
      return
    }
    onSubmitText()
  }

  return (
    <form className="composer" {...sec} {...SAY_IT_FORM_TOOL} onSubmit={submit}>
      <SparkIcon width={20} height={20} className="composer-spark" />
      <input name="text" value={text} onChange={(e) => onText(e.target.value)} placeholder="Say it: fed 4oz, she's down" aria-label="Log in your own words" />
      <MicButton speech={speech} />
      <button type="submit" className="icon-button send" aria-label="Log it" disabled={!text.trim()}>
        <SendIcon width={20} height={20} />
      </button>
    </form>
  )
}

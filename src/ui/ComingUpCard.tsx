import { useState } from 'react'
import { rangeText, tonightText } from '../domain/outlook'
import { MoonIcon, SparkIcon } from './icons'
import { clock } from './kinds'
import { useSection } from './themeContext'
import type { ComingUpProps, InsightRowProps } from './today.model'
import { checkupNote, shortDate, tonightFor } from './todayRules'

// Three items at most and advice behind a tap, so the screen stays calm.
export function ComingUpCard({ on, baby, now, outlook, checkup, onAsk }: Readonly<ComingUpProps>) {
  const [open, setOpen] = useState<string>()
  const sec = useSection('advice')
  const items = outlook.items.slice(0, 3)
  const tonight = tonightFor({ now, outlook })
  const toggle = (id: string) => setOpen(open === id ? undefined : id)
  return (
    <section className="card insight" {...sec}>
      <div className="card-head">
        <h3>
          <SparkIcon width={20} height={20} /> Coming up
        </h3>
      </div>
      <div className="stack">
        {items.map((item) => (
          <InsightRow
            key={item.id}
            title={item.title}
            when={rangeText(item, clock)}
            note={item.note}
            advice={item.advice}
            open={open === item.id}
            onToggle={() => toggle(item.id)}
          />
        ))}
        {checkup && (
          <InsightRow
            title={<>Checkup: {checkup.label}</>}
            when={shortDate(checkup.around)}
            note={checkupNote(checkup.vaccines)}
            advice="US schedule (2025 CDC/AAP). Book ahead and confirm the plan with your pediatrician."
            open={open === 'checkup'}
            onToggle={() => toggle('checkup')}
          />
        )}
        {tonight && (
          <p className="tonight">
            <MoonIcon width={16} height={16} /> Tonight: {tonightText(tonight, clock)}
          </p>
        )}
      </div>
      {items.some((i) => i.basis !== 'own') && <p className="fine">Typical ranges for age, not medical advice. Confirm with your pediatrician.</p>}
      {on('agent') && (
        <div className="tip-actions">
          <button
            type="button"
            className="link muted"
            onClick={() => onAsk(`Predict the rest of ${baby}'s day and give me advice based on recent sleep, feeding, and diaper logs.`)}
          >
            Ask the coach
          </button>
        </div>
      )}
    </section>
  )
}

function InsightRow({ title, when, note, advice, open, onToggle }: Readonly<InsightRowProps>) {
  return (
    <button type="button" className="insight-row" aria-expanded={open} onClick={onToggle}>
      <span className="card-head">
        <b>{title}</b>
        <span className="range">{when}</span>
      </span>
      <small className="muted">{note}</small>
      {open && <p>{advice}</p>}
    </button>
  )
}

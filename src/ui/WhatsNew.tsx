import { useState } from 'react'
import type { Tab } from '../app.model'
import type { WhatsNewItem } from '../domain/whatsNew.model'
import { Sheet } from './controls'
import { SparkIcon } from './icons'

const TAB_NAMES: Record<Tab, string> = {
  today: 'Today',
  timeline: 'Timeline',
  activity: 'Activity',
  log: 'Log',
  analytics: 'Analytics',
  growth: 'Growth & milestones',
  vaccines: 'Vaccines',
  calendar: 'Calendar',
  agent: 'Agent',
  profile: 'Profile',
}

interface WhatsNewBannerProps {
  readonly count: number
  readonly onOpen: () => void
  readonly onDismiss: () => void
}

/** Non-intrusive highlight on Today when unseen feature highlights are waiting. */
export function WhatsNewBanner({ count, onOpen, onDismiss }: Readonly<WhatsNewBannerProps>) {
  return (
    <section className="card whats-new-card">
      <div className="card-head">
        <h3>
          <span className="round-icon lilac small">
            <SparkIcon />
          </span>
          What&apos;s new ({count})
        </h3>
        <button type="button" className="text-button" onClick={onDismiss}>
          Dismiss
        </button>
      </div>
      <p className="muted">New tools and shortcuts are ready to try.</p>
      <div className="row-actions">
        <button type="button" className="pill primary" onClick={onOpen}>
          Take a quick look
        </button>
      </div>
    </section>
  )
}

interface WhatsNewSheetProps {
  readonly items: readonly WhatsNewItem[]
  readonly onVisitTab: (tab: Tab, id: string) => void
  readonly onMarkSeen: (ids?: readonly string[]) => void
  readonly onClose: () => void
}

/** Modal tour sheet stepping through rolled-out feature highlights one at a time. */
export function WhatsNewSheet({ items, onVisitTab, onMarkSeen, onClose }: Readonly<WhatsNewSheetProps>) {
  const [step, setStep] = useState(0)
  const index = Math.min(step, Math.max(0, items.length - 1))
  const current = items[index]
  if (!current) return null

  const isLast = index >= items.length - 1
  const next = () => {
    onMarkSeen([current.id])
    if (isLast) onClose()
    else setStep(index + 1)
  }
  const skipAll = () => {
    onMarkSeen(items.map((i) => i.id))
    onClose()
  }

  return (
    <Sheet title={`What's new · Step ${index + 1} of ${items.length}`} onClose={onClose}>
      <div className="stack">
        <h4>{current.title}</h4>
        <p>{current.body}</p>
        <div className="row-actions">
          <button type="button" className="pill quiet" onClick={() => onVisitTab(current.tab, current.id)}>
            Open {TAB_NAMES[current.tab]}
          </button>
          <button type="button" className="pill primary" onClick={next}>
            {isLast ? 'Done' : 'Next'}
          </button>
          {!isLast && (
            <button type="button" className="text-button" onClick={skipAll}>
              Skip all
            </button>
          )}
        </div>
      </div>
    </Sheet>
  )
}

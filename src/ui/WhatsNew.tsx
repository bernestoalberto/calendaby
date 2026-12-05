import { useEffect, useId, useRef, useState } from 'react'
import type { WhatsNewItem } from '../domain/whatsNew.model'
import { Sheet } from './controls'
import { SparkIcon } from './icons'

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
  readonly onVisitTab: (item: WhatsNewItem) => void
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
        {current.where && <p className="tour-where">Where: {current.where}</p>}
        <p>{current.body}</p>
        <div className="row-actions">
          <button type="button" className="pill quiet" onClick={() => onVisitTab(current)}>
            Show me where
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

/**
 * Highlights the target control in place with a glowing ring and a manual popover callout
 * tethered via CSS Anchor Positioning (falling back to a bottom card where unsupported).
 */
export function TourSpotlight({ item, onDone }: Readonly<{ item: WhatsNewItem; onDone: () => void }>) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const target = item.target ? document.querySelector<HTMLElement>(`[data-tour="${item.target}"]`) : null
    if (target) {
      target.dataset.tourActive = 'true'
      target.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    const pop = ref.current as (HTMLDialogElement & { showPopover?: () => void; hidePopover?: () => void }) | null
    if (pop) {
      if (typeof pop.showPopover === 'function') {
        try {
          pop.showPopover()
        } catch {
          pop.setAttribute('open', '')
        }
      } else {
        pop.setAttribute('open', '')
      }
      pop.querySelector('button')?.focus()
    }
    return () => {
      if (target) delete target.dataset.tourActive
      if (pop && typeof pop.hidePopover === 'function') {
        try {
          pop.hidePopover()
        } catch {
          /* already hidden */
        }
      }
    }
  }, [item])

  return (
    <dialog ref={ref} className="tour-callout" popover="manual" aria-labelledby={titleId}>
      <div className="tour-callout-head">
        <h2 id={titleId}>{item.title}</h2>
        <button type="button" className="pill primary" onClick={onDone}>
          Got it
        </button>
      </div>
      {item.where && <p className="tour-where">Tap here: {item.where}</p>}
      <p className="muted">{item.body}</p>
    </dialog>
  )
}

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BottleIcon, BreastIcon, ChevronLeftIcon, ChevronRightIcon, DiaperIcon, FaceIcon, MoonIcon, NoteIcon, PillIcon, PumpIcon, SunIcon } from './icons'
import { useSection } from './themeContext'
import type { QuickButtonProps, QuickCardProps, QuickRowProps, ScrollEdges } from './today.model'
import { quickStep } from './todayRules'

export function QuickCard({ on, asleep, onQuick, onToggleSleep }: Readonly<QuickCardProps>) {
  const sec = useSection('quick')
  return (
    <section {...sec}>
      <QuickRow>
        <QuickButton className="quick feed" icon={<BottleIcon />} label="Bottle" onClick={() => onQuick('feed')} />
        <QuickButton className="quick breast" icon={<BreastIcon />} label="Breast" onClick={() => onQuick('breast')} />
        <QuickButton className="quick diaper" icon={<DiaperIcon />} label="Diaper" onClick={() => onQuick('diaper')} />
        <QuickButton
          className={asleep ? 'quick sleep on' : 'quick sleep'}
          icon={asleep ? <SunIcon /> : <MoonIcon />}
          label={asleep ? 'Wake' : 'Sleep'}
          onClick={onToggleSleep}
        />
        <QuickButton className="quick med" icon={<PillIcon />} label="Meds" onClick={() => onQuick('med')} />
        {on('pumping') && <QuickButton className="quick pump" icon={<PumpIcon />} label="Pump" onClick={() => onQuick('pump')} />}
        {on('activities') && <QuickButton className="quick activity" icon={<FaceIcon />} label="Play" onClick={() => onQuick('activity')} />}
        <QuickButton className="quick note" icon={<NoteIcon />} label="Note" onClick={() => onQuick('note')} />
      </QuickRow>
    </section>
  )
}

function QuickButton({ className, icon, label, onClick }: Readonly<QuickButtonProps>) {
  return (
    <button type="button" className={className} onClick={onClick}>
      <span>{icon}</span>
      {label}
    </button>
  )
}

/** Swipe on touch, scroll sideways on a trackpad, arrows for a mouse, arrow keys between options. */
function QuickRow({ children }: Readonly<QuickRowProps>) {
  const row = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState<ScrollEdges>({ prev: false, next: false })

  function measure() {
    const el = row.current
    if (!el) return
    setEdges({ prev: el.scrollLeft > 1, next: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 })
  }

  useEffect(() => {
    const el = row.current
    if (!el) return
    measure()
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    return () => resize.disconnect()
  }, [])

  function page(dir: 1 | -1) {
    const el = row.current
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.8 })
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = quickStep(e.key)
    if (!step) return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('.quick')]
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = buttons[at + step]
    if (at === -1 || !next) return
    e.preventDefault()
    next.focus()
  }

  return (
    <div className="quick-carousel">
      {/* No roving tab stop: Tab still reaches every option, and the arrow keys are an extra way between them. */}
      <div className="quick-row" role="toolbar" aria-label="Quick log" tabIndex={-1} ref={row} onScroll={measure} onKeyDown={onKeyDown}>
        {children}
      </div>
      {edges.prev && (
        <button type="button" className="quick-arrow prev" aria-label="Show earlier options" tabIndex={-1} onClick={() => page(-1)}>
          <ChevronLeftIcon width={18} height={18} />
        </button>
      )}
      {edges.next && (
        <button type="button" className="quick-arrow next" aria-label="Show more options" tabIndex={-1} onClick={() => page(1)}>
          <ChevronRightIcon width={18} height={18} />
        </button>
      )}
    </div>
  )
}

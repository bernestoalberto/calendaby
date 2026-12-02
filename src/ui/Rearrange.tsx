import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { flushSync } from 'react-dom'
import { placeCard, stepCard, type CardId } from '../domain/cardOrder'
import { ChevronDownIcon, ChevronUpIcon, GripIcon } from './icons'

const NAMES: Record<CardId, string> = {
  sayIt: 'Say-it box',
  logGap: 'Log reminder',
  quick: 'Quick buttons',
  feed: 'Last feed',
  diaper: 'Last diaper',
  sleep: 'Last sleep',
  med: 'Last medicine',
  nap: 'Next nap',
  insights: 'Assistant notes',
  sleepIssues: 'Sleep log warnings',
  growth: 'Growth',
  vaccines: 'Vaccines',
  totals: "Today's totals",
  comingUp: 'Coming up',
  handoff: 'Handoff',
}

/** How close to the top or bottom of the screen a drag starts scrolling; the bottom allows for the tab bar. */
const EDGE_TOP = 90
const EDGE_BOTTOM = 130
const SCROLL_STEP = 8

interface Drag {
  id: CardId
  pointerId: number
  startY: number
  startScroll: number
  y: number
  offset: number
  /** The card the dragged one would land before; null is the end, undefined is where it already is. */
  before?: CardId | null
}

interface Props {
  order: CardId[]
  visible: ReadonlySet<CardId>
  onChange: (order: CardId[]) => void
  onReset: () => void
  onDone: () => void
}

/** Today's cards as a plain list to reorder: drag the handle, or use the arrows. */
export function Rearrange({ order, visible, onChange, onReset, onDone }: Readonly<Props>) {
  const shown = order.filter((id) => visible.has(id))
  const list = useRef<HTMLUListElement>(null)
  const doneButton = useRef<HTMLButtonElement>(null)
  const active = useRef<Drag>(undefined)
  const frame = useRef(0)
  const [drag, setDrag] = useState<Drag>()
  const [message, setMessage] = useState('')

  function apply(next: CardId[], id: CardId, focus?: HTMLElement) {
    if (next === order) return
    const update = () => {
      flushSync(() => onChange(next))
      // Moving the row drops focus, so it goes back to the button that was pressed.
      focus?.focus()
    }
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(update)
    else update()
    const after = next.filter((other) => visible.has(other))
    setMessage(`${NAMES[id]} moved to position ${after.indexOf(id) + 1} of ${after.length}`)
  }

  function track() {
    const d = active.current
    if (!d || !list.current) return
    const rows = [...list.current.querySelectorAll<HTMLElement>('li')]
    const below = rows.find((row) => {
      const box = row.getBoundingClientRect()
      return row.dataset.card !== d.id && d.y < box.top + box.height / 2
    })
    const before = (below?.dataset.card as CardId | undefined) ?? null
    const stays = before === (shown[shown.indexOf(d.id) + 1] ?? null)
    active.current = { ...d, before: stays ? undefined : before, offset: d.y - d.startY + window.scrollY - d.startScroll }
    setDrag(active.current)
  }

  function autoScroll() {
    const d = active.current
    if (!d) return
    let step = 0
    if (d.y < EDGE_TOP) step = -SCROLL_STEP
    else if (d.y > window.innerHeight - EDGE_BOTTOM) step = SCROLL_STEP
    if (step) {
      window.scrollBy(0, step)
      track()
    }
    frame.current = requestAnimationFrame(autoScroll)
  }

  function start(e: ReactPointerEvent<HTMLElement>, id: CardId) {
    if (e.button !== 0 || active.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    active.current = { id, pointerId: e.pointerId, startY: e.clientY, startScroll: window.scrollY, y: e.clientY, offset: 0 }
    setDrag(active.current)
    frame.current = requestAnimationFrame(autoScroll)
  }

  function move(e: ReactPointerEvent<HTMLElement>) {
    if (active.current?.pointerId !== e.pointerId) return
    active.current.y = e.clientY
    track()
  }

  function end(drop: boolean) {
    const d = active.current
    if (!d) return
    active.current = undefined
    cancelAnimationFrame(frame.current)
    setDrag(undefined)
    if (drop && d.before !== undefined) apply(placeCard(order, d.id, d.before, visible), d.id)
  }

  // Attached again on each render so Escape always sees the current drag.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && end(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  // Focus moves into the list that replaced the cards, so keyboard and TalkBack users are not left behind.
  useEffect(() => {
    doneButton.current?.focus()
    return () => cancelAnimationFrame(frame.current)
  }, [])

  return (
    <section className="card rearrange" aria-labelledby="rearrange-title">
      <div className="card-head">
        <h3 id="rearrange-title">Rearrange cards</h3>
        <button type="button" ref={doneButton} className="pill primary" onClick={onDone}>
          Done
        </button>
      </div>
      <p className="muted small">Drag a handle or use the arrows. Cards that are switched off or empty keep their place.</p>
      <ul ref={list} className={drag?.before === null ? 'drop-end' : undefined}>
        {shown.map((id, i) => (
          <li
            key={id}
            data-card={id}
            className={[drag?.id === id && 'dragging', drag?.before === id && 'drop-before'].filter(Boolean).join(' ') || undefined}
            style={{ viewTransitionName: `card-${id}`, translate: drag?.id === id ? `0 ${drag.offset}px` : undefined }}
          >
            <span
              className="drag-handle"
              aria-hidden="true"
              onPointerDown={(e) => start(e, id)}
              onPointerMove={move}
              onPointerUp={(e) => active.current?.pointerId === e.pointerId && end(true)}
              onPointerCancel={() => end(false)}
              onLostPointerCapture={() => end(false)}
            >
              <GripIcon width={20} height={20} />
            </span>
            <span className="rearrange-name">{NAMES[id]}</span>
            <button
              type="button"
              className="icon-button"
              aria-label={`Move ${NAMES[id]} up`}
              aria-disabled={i === 0}
              onClick={(e) => apply(stepCard(order, id, -1, visible), id, e.currentTarget)}
            >
              <ChevronUpIcon width={20} height={20} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Move ${NAMES[id]} down`}
              aria-disabled={i === shown.length - 1}
              onClick={(e) => apply(stepCard(order, id, 1, visible), id, e.currentTarget)}
            >
              <ChevronDownIcon width={20} height={20} />
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="link muted" onClick={onReset}>
        Reset order
      </button>
      <output className="visually-hidden">
        {message}
      </output>
    </section>
  )
}

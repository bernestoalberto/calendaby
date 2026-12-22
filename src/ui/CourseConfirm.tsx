import type { CourseConfirmProps, DoseRing } from './courseConfirm.model'
import { Sheet } from './controls'
import { CheckIcon } from './icons'

const TITLE = 'Start this course?'
const RING_TEXT: Record<DoseRing, string> = {
  always: 'You get a reminder for each dose until the last day.',
  open: 'You get a reminder for each dose, but only while Calendaby is open in this browser.',
  off: 'Reminders are off on this phone, so nothing will ring. Turn them on in Profile with Enable smart reminders.',
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

/** Shows what was understood as a prescription course; nothing is saved until the parent presses Start. */
export function CourseConfirm({ courses, baby, ring, onStart, onClose }: Readonly<CourseConfirmProps>) {
  return (
    <Sheet
      title={TITLE}
      onClose={onClose}
      footer={
        <button type="button" className="pill primary wide tall" onClick={onStart}>
          <CheckIcon width={20} height={20} /> Start and log dose 1
        </button>
      }
    >
      <div className="stack">
        {courses.map((c) => (
          <section key={c.name} className="card">
            <h2>{c.name}</h2>
            <p>
              For {baby}: {plural(c.days, 'day')}, {plural(c.perDay, 'time')} a day
              {c.doseMl ? `, ${c.doseMl} ml each` : ''}
              {c.note ? `, ${c.note}` : ''}
            </p>
          </section>
        ))}
        <p className="muted">Check it against the label. {RING_TEXT[ring]}</p>
        <button type="button" className="pill quiet" onClick={onClose}>
          Not now
        </button>
      </div>
    </Sheet>
  )
}

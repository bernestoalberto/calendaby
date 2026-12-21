import { Badge } from './controls'
import { PillIcon } from './icons'
import { clock } from './kinds'
import type { CourseCardProps } from './today.model'
import { TodayCard } from './TodayCard'

const COURSE_TITLE = 'Prescription course'

function nextText(nextAt: number | undefined): string {
  return nextAt === undefined ? 'last dose given' : `next dose ${clock(nextAt)}`
}

/** One card per running course: the day, the next dose and the note, with one tap to log a dose or stop it. */
export function CourseCard({ courses = [], onCourseDose, onCourseStop }: Readonly<CourseCardProps>) {
  return courses.map((c) => (
    <TodayCard
      key={c.id}
      className="tip"
      tone="lilac"
      icon={<PillIcon />}
      title={`${COURSE_TITLE}: ${c.name}`}
      badge={<Badge>{c.dayText}</Badge>}
      actions={[
        onCourseDose ? { label: 'Dose given', name: `Dose of ${c.name} given`, onClick: () => onCourseDose(c.id) } : false,
        onCourseStop ? { label: 'Stop course', name: `Stop the ${c.name} course`, onClick: () => onCourseStop(c.id) } : false,
      ]}
    >
      <p className="muted">
        {nextText(c.nextAt)}
        {c.note ? `, ${c.note}` : ''}
      </p>
    </TodayCard>
  ))
}

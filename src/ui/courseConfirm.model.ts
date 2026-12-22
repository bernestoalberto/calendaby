import type { MedCourseInput } from '../domain/medCourse.model'

/** Whether dose alerts ring: always (the phone app), only while the page is open (web), or not at all. */
export type DoseRing = 'always' | 'open' | 'off'

export interface CourseConfirmProps {
  courses: readonly MedCourseInput[]
  baby: string
  ring: DoseRing
  onStart: () => void
  onClose: () => void
}

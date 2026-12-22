import type { MedCourseInput } from '../domain/medCourse.model'

export interface CourseConfirmProps {
  courses: readonly MedCourseInput[]
  baby: string
  /** Reminders are on for this phone and notifications are allowed, so dose alerts will ring. */
  reminding: boolean
  onStart: () => void
  onClose: () => void
}

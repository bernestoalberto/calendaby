import type { MedCourseInput } from '../domain/medCourse.model'

export interface CourseConfirmProps {
  courses: readonly MedCourseInput[]
  baby: string
  onStart: () => void
  onClose: () => void
}

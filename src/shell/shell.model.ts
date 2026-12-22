import type { DoseRing } from '../ui/courseConfirm.model'
import type { HandoffBrief } from '../agents/handoff'
import type { ActivityType } from '../domain/activities'
import type { ChildProfile } from '../domain/children.model'
import type { BabyEvent } from '../domain/events'
import type { MedCourseInput } from '../domain/medCourse.model'
import type { Schedule } from '../domain/schedule'
import type { SleepPhase } from '../domain/sleepWhen'
import type { Theme } from '../domain/theme'
import type { MeasureTypeOption, NewTrackerInput, TrackerColor, TrackerDef, TrackerIcon } from '../domain/trackerStore.model'
import type { TrackerField } from '../domain/trackerSync.model'
import type { WhatsNewItem } from '../domain/whatsNew.model'
import type { Tab, Toast } from '../app.model'
import type { SheetId } from '../state/appState.model'
import type { EventEdit } from '../ui/EditSheet'
import type { sleepContext } from '../ui/editDrafts'
import type { Unit } from '../ui/time'

export type TopBarProps = Readonly<{
  theme: Theme
  baby: string
  babyPhoto?: string
  kids?: readonly ChildProfile[]
  activeChildId?: string
  onSelectChild?: (id: string) => void
  age: string | undefined
  caregiver: string
  caregiverPhoto?: string
  tab: Tab
  onOpenProfile: () => void
  onOpenLog: () => void
}>

export type BottomNavProps = Readonly<{
  theme: Theme
  tab: Tab
  on: (featureId: string) => boolean
  onSelect: (tab: Tab) => void
}>

export type OverlaysProps = Readonly<{
  toast: Toast | null
  onUndo: (events: BabyEvent[]) => void
  sleepPrompt: SleepPhase | null
  baby: string
  now: number
  currentSleepStart: number | undefined
  sleepAgoChoices: number[]
  sleepLimitH: number
  onPickSleepTime: (at: number) => void
  onCloseSleepPrompt: () => void
  /** Courses read from "Say it", waiting for the parent to start them; empty for none. */
  courseRequest: readonly MedCourseInput[]
  doseRing: DoseRing
  onStartCourseRequest: () => void
  onCloseCourseRequest: () => void
  editing: BabyEvent[] | null
  unit: Unit
  activityTypes: ActivityType[]
  editPartner: ReturnType<typeof sleepContext>['partner']
  editRunning: boolean
  /** The same settings as Profile > Dashboard cards, opened from Today. */
  onSaveEdit: (edits: EventEdit[]) => Promise<string | undefined>
  onCloseEdit: () => void
  sheet: SheetId
  onCloseSheet: () => void
  caregiver: string
  brief: HandoffBrief
  onShareHandoff: () => void
  whatsNewItems?: readonly WhatsNewItem[]
  onVisitWhatsNew?: (item: WhatsNewItem) => void
  onMarkWhatsNewSeen?: (ids?: readonly string[]) => void
  spotlight?: WhatsNewItem | null
  onDismissSpotlight?: () => void
  trackers?: readonly TrackerDef[]
  trackerIcons?: readonly TrackerIcon[]
  trackerColors?: readonly TrackerColor[]
  measureTypes?: readonly MeasureTypeOption[]
  onCreateTracker?: (input: NewTrackerInput) => Promise<void>
  onUpdateTracker?: (trackerId: string, field: TrackerField, value: string) => Promise<void>
  onPinTracker?: (trackerId: string, pinned: boolean) => Promise<void>
  yearReviewEvents?: readonly BabyEvent[]
  yearReviewSchedule?: Schedule
  onShareYearReview?: (text: string) => void
}>

import { useMemo, useState } from 'react'
import type { ActivityType } from '../domain/activities'
import type { BabyEvent, DraftEvent } from '../domain/events'
import { latestWeightG } from '../domain/feedGuidance'
import type { FeedAgeBand } from '../domain/feedGuidance.model'
import { predictLogDefaults } from '../domain/logDefaults'
import { checkLogRule } from '../domain/logRules'
import { nursingDraft, EMPTY_TIMER, type NursingTimer } from '../domain/nursing'
import type { ListId } from '../domain/options'
import type { SleepSession } from '../domain/summary'
import { sleepLengthWarning } from '../domain/sleepWhen'
import type { NewTrackerInput, TrackerDef } from '../domain/trackerStore.model'
import type { VaccineType } from '../domain/vaccines'
import type { When } from '../domain/when'
import { CHOICE_ICON_COMPONENTS } from './choiceIcons'
import { useChoices } from './choicesContext'
import { Badge, Segmented } from './controls'
import { CheckIcon, MoonIcon } from './icons'
import { LogCards, type LogCardProps } from './LogCards'
import type { SolidsAdvice } from '../domain/solids.model'
import type { RedFlag } from '../knowledge/red-flags.model'
import type { MedCourseInput } from '../domain/medCourse.model'
import type { LogTimerKind } from '../domain/logTimers.model'
import type { LogLimits } from '../domain/timingConfig.model'
import { breastfeedingTab, feedingTimers } from '../domain/feedingButtons'
import { keepsForm, stopSavedLogTimer, tabChanged } from './logEntry'
import { BREAST_TABS, clearedForm, holdsAmount, isBreastTab, logDrafts, pillTab, logTimes, prefilledForm, sleepRangeOk, type ChosenTimes, type LogContext, type LogForm, type LogTab } from './logDrafts'
import { duration, type Unit } from './time'
import { WhenField } from './WhenField'

export type { LogTab }

// Kept out of render so the component stays pure.
const nowMs = () => Date.now()

const UNTOUCHED: ChosenTimes = { when: null, fell: null, woke: null }

interface Props {
  baby: string
  now: number
  unit: Unit
  ageWeeks?: number
  feedBands?: readonly FeedAgeBand[]
  events?: readonly BabyEvent[]
  activityTypes: ActivityType[]
  vaccineTypes: VaccineType[]
  trackers?: TrackerDef[]
  /** The editable lists (tags, medicines, preset amounts and durations), read from the database. */
  lists: Record<ListId, string[]>
  on: (feature: string) => boolean
  onAddActivityType: (label: string) => Promise<ActivityType | undefined>
  onCreateTracker?: (input: NewTrackerInput) => Promise<TrackerDef | undefined>
  onAddVaccineType: (label: string) => Promise<VaccineType | undefined>
  tab: LogTab
  /** The tracker the form opens on, when a Today card asked for one. */
  startTracker?: string
  onTab: (t: LogTab) => void
  onUnit: (u: Unit) => void
  asleep: boolean
  current?: SleepSession
  awakeSince?: number
  timer: NursingTimer
  onTimer: (t: NursingTimer) => void
  onSave: (drafts: DraftEvent[]) => void
  onToggleSleep: () => void
  /** The longest sleep, in hours, saved without a warning. */
  limitH: number
  /** Age advice on the Solids tab; a note only, never a reason to block Save. */
  solidsAdvice?: SolidsAdvice
  redFlags?: readonly RedFlag[]
  onStartCourse: (input: MedCourseInput) => void
  logTimers: Partial<Record<LogTimerKind, number>>
  onLogTimer: (kind: LogTimerKind, action: 'start' | 'cancel') => void
  /** The longest nursing, pump and activity entries, read from the database. */
  limits: LogLimits
  onHeadSteady?: () => void
}

const SAVE_LABELS: Record<LogTab, string> = {
  feed: 'Save Bottle',
  breast: 'Save Nursing',
  sleep: 'Save Sleep',
  diaper: 'Save Diaper',
  med: 'Save Medicine',
  note: 'Save Note',
  activity: 'Save Activity',
  pump: 'Save Pump',
  growth: 'Save Growth',
  vaccine: 'Save Vaccine',
  solids: 'Save Solids',
}

/** What the parent has filled in and chosen, until it is saved or the tab changes. */
function useLogEntry(p: Readonly<Props>) {
  // A unit synced from the other parent only applies while no amount is typed, so "4" oz never turns into 4 ml.
  const [unit, setUnit] = useState(p.unit)
  const defaults = useMemo(
    () =>
      predictLogDefaults({
        events: p.events ?? [],
        unit,
        defaultMed: p.lists.meds[0] ?? '',
        defaultActivity: p.activityTypes[0]?.id ?? '',
        activityIds: new Set(p.activityTypes.map((a) => a.id)),
      }),
    [p.events, unit, p.lists.meds, p.activityTypes],
  )
  const [form, setForm] = useState(() => prefilledForm(defaults, p.tab, p.startTracker))
  const [chosen, setChosen] = useState(UNTOUCHED)
  // Remounts the time fields after a save, so none stays on "Another day".
  const [round, setRound] = useState(0)
  const [seenTab, setSeenTab] = useState(p.tab)
  if (tabChanged(seenTab, p.tab)) {
    // The tab can change from outside (widget, Growth, Vaccines), so reset here, not only on a tab press.
    setSeenTab(p.tab)
    if (!keepsForm(seenTab, p.tab)) {
      setForm((current) => clearedForm(current, defaults, p.tab))
      setChosen(UNTOUCHED)
      setRound((n) => n + 1)
    }
  }
  if (unit !== p.unit && !holdsAmount(form)) setUnit(p.unit)
  const nursing = nursingDraft(p.timer, p.now)
  const stopwatchStart = p.tab === BREAST_TABS.nursing ? nursing?.at : undefined

  function context(now: number): LogContext {
    return { unit, nursing, limits: p.limits, vaccineTypes: p.vaccineTypes, trackers: p.trackers, ...logTimes(chosen, stopwatchStart, now) }
  }

  return {
    form,
    unit,
    /** The parent's own switch: the stepper has already converted the amount. */
    changeUnit(next: Unit) {
      setUnit(next)
      p.onUnit(next)
    },
    chosen,
    round,
    stopwatchStart,
    shown: context(p.now),
    set: (patch: Partial<LogForm>) => setForm((current) => ({ ...current, ...patch })),
    setTime: (key: keyof ChosenTimes) => (value: When | null) => setChosen((current) => ({ ...current, [key]: value })),
    drafts: (now: number) => logDrafts(p.tab, form, context(now)),
    reset() {
      setForm((current) => clearedForm(current, defaults, p.tab))
      setChosen(UNTOUCHED)
      setRound((n) => n + 1)
    },
  }
}

function LoggerHead({ baby, now, asleep, current, awakeSince }: Readonly<Pick<Props, 'baby' | 'now' | 'asleep' | 'current' | 'awakeSince'>>) {
  let status: string | undefined
  if (asleep && current) status = `Asleep ${duration(now - current.start)}`
  else if (awakeSince !== undefined) status = `Awake ${duration(now - awakeSince)}`
  return (
    <div className="logger-head">
      <span className="round-icon lilac big">
        <MoonIcon />
      </span>
      <div>
        <h2>
          Quick Logger {status && <Badge tone="sage">{status}</Badge>}
        </h2>
        <p>{baby}</p>
      </div>
    </div>
  )
}

export function Logger(p: Readonly<Props>) {
  const entry = useLogEntry(p)
  const agoChoices = p.lists.sleepAgo.map(Number)
  const { fellAt, wokeAt } = entry.shown
  const longSleep = p.tab === 'sleep' && sleepRangeOk(fellAt, wokeAt, p.now) && sleepLengthWarning(fellAt, wokeAt, p.limitH) !== undefined
  const previewDrafts = entry.drafts(p.now)
  const advice = previewDrafts.length > 0 && p.tab !== 'sleep' ? checkLogRule(previewDrafts[0], [...(p.events ?? [])], p.now) : undefined

  function save() {
    const drafts = entry.drafts(nowMs())
    if (drafts.length === 0) return
    if (p.tab === BREAST_TABS.nursing) p.onTimer(EMPTY_TIMER)
    stopSavedLogTimer(p.tab, p.logTimers, p.onLogTimer)
    p.onSave(drafts)
    entry.reset()
  }

  const feeding = { nursing: p.on('nursing'), pumping: p.on('pumping') }
  /** The Breastfeeding pill covers two tabs, so tapping it opens the one in use. */
  const pickTab = (tab: LogTab) =>
    p.onTab(tab === BREAST_TABS.nursing ? breastfeedingTab(p.events ?? [], feeding, feedingTimers(p.timer, p.logTimers)) : tab)

  const cardProps: LogCardProps = {
    ...p,
    weightG: latestWeightG(p.events),
    modeSwitch: feeding.nursing && feeding.pumping,
    form: entry.form,
    unit: entry.unit,
    onUnit: entry.changeUnit,
    set: entry.set,
    pastSleep: {
      fell: entry.chosen.fell,
      woke: entry.chosen.woke,
      fellAt: entry.shown.fellAt,
      wokeAt: entry.shown.wokeAt,
      onFell: entry.setTime('fell'),
      onWoke: entry.setTime('woke'),
      agoChoices,
      round: entry.round,
    },
  }

  const logTabs = useChoices('logTab', p.on).map((c) => {
    const Icon = c.icon ? CHOICE_ICON_COMPONENTS[c.icon] : undefined
    return {
      value: c.value as LogTab,
      tour: `log-tab-${c.value}`,
      label: Icon ? (
        <>
          <Icon width={18} height={18} /> {c.label}
        </>
      ) : (
        c.label
      ),
    }
  })

  return (
    <div className="stack logger">
      <LoggerHead {...p} />

      <div className="tab-scroll">
        <Segmented variant="pills" label="What to log" value={pillTab(p.tab)} onChange={pickTab} options={logTabs} />
      </div>

      <LogCards {...cardProps} />

      {p.tab !== 'sleep' && (
        <section className="card">
          <WhenField
            key={entry.round}
            label={isBreastTab(p.tab) ? 'Started' : 'Time'}
            value={entry.chosen.when}
            at={entry.shown.at}
            now={p.now}
            onChange={entry.setTime('when')}
            untouched={entry.stopwatchStart === undefined ? 'Now' : 'Stopwatch start'}
            resettable
            anyDay
          />
        </section>
      )}

      {advice?.severity === 'error' && (
        <section className="card" role="alert">
          <p className="warning">
            {advice.message} {advice.suggestion}
          </p>
          {advice.action && (
            <button type="button" className="chip" onClick={p.onToggleSleep}>
              {advice.action === 'wake' ? 'Wake now' : 'Log sleep'}
            </button>
          )}
        </section>
      )}
      {advice?.severity === 'info' && (
        <output className="card">
          <p className="muted small">
            {advice.message} {advice.suggestion}
          </p>
          {advice.action && (
            <button type="button" className="chip" onClick={p.onToggleSleep}>
              {advice.action === 'wake' ? 'Wake now' : 'Log sleep'}
            </button>
          )}
        </output>
      )}

      <div className="save-bar">
        <button type="button" className="pill primary wide tall" disabled={previewDrafts.length === 0 || advice?.severity === 'error'} onClick={save}>
          <CheckIcon width={20} height={20} /> {longSleep ? 'Save anyway' : SAVE_LABELS[p.tab]}
        </button>
      </div>
    </div>
  )
}

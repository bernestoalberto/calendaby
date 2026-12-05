import { useMemo, useState } from 'react'
import type { ActivityType } from '../domain/activities'
import type { BabyEvent, DraftEvent } from '../domain/events'
import { predictLogDefaults } from '../domain/logDefaults'
import { checkLogRule } from '../domain/logRules'
import { nursingDraft, EMPTY_TIMER, type NursingTimer } from '../domain/nursing'
import type { ListId } from '../domain/options'
import type { SleepSession } from '../domain/summary'
import { sleepLengthWarning } from '../domain/sleepWhen'
import type { NewTrackerInput, TrackerDef } from '../domain/trackerStore.model'
import type { VaccineType } from '../domain/vaccines'
import type { When } from '../domain/when'
import { Badge, Segmented } from './controls'
import { BottleIcon, BreastIcon, CheckIcon, DiaperIcon, FaceIcon, MoonIcon, NoteIcon, PillIcon, PumpIcon, RulerIcon } from './icons'
import { LogCards, type LogCardProps } from './LogCards'
import { tabChanged } from './logEntry'
import { clearedForm, holdsAmount, logDrafts, logTimes, prefilledForm, sleepRangeOk, type ChosenTimes, type LogContext, type LogForm, type LogTab } from './logDrafts'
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
}

/** The tabs in the order they are used; some belong to a feature switch. */
const TABS: { value: LogTab; label: string; Icon: typeof BottleIcon; feature?: string }[] = [
  { value: 'feed', label: 'Bottle', Icon: BottleIcon },
  { value: 'breast', label: 'Breast', Icon: BreastIcon },
  { value: 'diaper', label: 'Diaper', Icon: DiaperIcon },
  { value: 'sleep', label: 'Sleep', Icon: MoonIcon },
  { value: 'med', label: 'Meds & Health', Icon: PillIcon },
  { value: 'activity', label: 'Tummy & Play', Icon: FaceIcon, feature: 'activities' },
  { value: 'pump', label: 'Pump', Icon: PumpIcon, feature: 'pumping' },
  { value: 'growth', label: 'Growth', Icon: RulerIcon, feature: 'growth' },
  { value: 'vaccine', label: 'Vaccines', Icon: PillIcon, feature: 'vaccines' },
  { value: 'note', label: 'Note', Icon: NoteIcon },
]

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
  const [form, setForm] = useState(() => prefilledForm(defaults, p.tab))
  const [chosen, setChosen] = useState(UNTOUCHED)
  // Remounts the time fields after a save, so none stays on "Another day".
  const [round, setRound] = useState(0)
  const [seenTab, setSeenTab] = useState(p.tab)
  if (tabChanged(seenTab, p.tab)) {
    // The tab can change from outside (widget, Growth, Vaccines), so reset here, not only on a tab press.
    setSeenTab(p.tab)
    setForm((current) => clearedForm(current, defaults, p.tab))
    setChosen(UNTOUCHED)
    setRound((n) => n + 1)
  }
  if (unit !== p.unit && !holdsAmount(form)) setUnit(p.unit)
  const nursing = nursingDraft(p.timer, p.now)
  const stopwatchStart = p.tab === 'breast' ? nursing?.at : undefined

  function context(now: number): LogContext {
    return { unit, nursing, vaccineTypes: p.vaccineTypes, trackers: p.trackers, ...logTimes(chosen, stopwatchStart, now) }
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
    if (p.tab === 'breast') p.onTimer(EMPTY_TIMER)
    p.onSave(drafts)
    entry.reset()
  }

  const cardProps: LogCardProps = {
    ...p,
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

  return (
    <div className="stack logger">
      <LoggerHead {...p} />

      <div className="tab-scroll">
        <Segmented
          variant="pills"
          label="What to log"
          value={p.tab}
          onChange={p.onTab}
          options={TABS.filter((t) => !t.feature || p.on(t.feature)).map(({ value, label, Icon }) => ({
            value,
            label: (
              <>
                <Icon width={18} height={18} /> {label}
              </>
            ),
          }))}
        />
      </div>

      <LogCards tab={p.tab} {...cardProps} />

      {p.tab !== 'sleep' && (
        <section className="card">
          <WhenField
            key={entry.round}
            label={p.tab === 'breast' ? 'Started' : 'Time'}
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

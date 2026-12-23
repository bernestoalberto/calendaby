import { useState, type ReactNode } from 'react'
import type { ActivityType } from '../domain/activities'
import { clampFeedAmount, feedGuidance, MIN_FEED } from '../domain/feedGuidance'
import type { FeedAgeBand } from '../domain/feedGuidance.model'
import type { FeedMax } from '../domain/feedMax.model'
import { MAX_COURSE_DAYS } from '../domain/medCourse'
import { bodyUnits } from '../domain/growth'
import { elapsed, lastSide, switchSide, toggle, EMPTY_TIMER, type NursingTimer, type Side } from '../domain/nursing'
import { timerMinutes } from '../domain/logTimers'
import type { LogLimits } from '../domain/timingConfig.model'
import type { MedCourseInput } from '../domain/medCourse.model'
import type { LogTimerKind } from '../domain/logTimers.model'
import type { ListId } from '../domain/options'
import type { SolidsAdvice } from '../domain/solids.model'
import type { RedFlag } from '../knowledge/red-flags.model'
import type { SleepSession } from '../domain/summary'
import { SOURCES } from '../knowledge/sources'
import { sleepLengthWarning } from '../domain/sleepWhen'
import type { NewTrackerInput, TrackerDef } from '../domain/trackerStore.model'
import { MEASURE, type MeasureType } from '../domain/trackerSync.model'
import type { VaccineType } from '../domain/vaccines'
import type { When } from '../domain/when'
import { NotePhotoPicker } from './NotePhotoPicker'
import { useChoices } from './choicesContext'
import { stoolFlag } from './stoolFlag'
import { useFeedMax } from './feedMaxContext'
import { Badge, Segmented, SleepWarning, TagChips } from './controls'
import { BottleIcon, BreastIcon, ClockIcon, DiaperIcon, FaceIcon, MinusIcon, PauseIcon, PillIcon, PlayIcon, PlusIcon, PumpIcon, RulerIcon, StopIcon, SwapIcon } from './icons'
import { clock } from './kinds'
import { BREAST_TABS, sleepRangeOk, type LogForm, type LogTab } from './logDrafts'
import { MeasureFields } from './MeasureFields'
import { plausibleReading } from '../domain/temperature'
import type { PresetValuesProps } from './logCards.model'
import { TemperatureBadge } from './TemperatureBadge'
import { tintProps, useTemperatureTint } from './temperatureLimitsContext'
import { duration, OZ, stopwatch, type Unit } from './time'
import { WhenField } from './WhenField'

// Kept out of render so the components stay pure.
const nowMs = () => Date.now()

const STEP = { oz: 0.5, ml: 10 }

/** What every card on the Log screen can read and change. */
export interface LogCardProps {
  baby: string
  now: number
  unit: Unit
  ageWeeks?: number
  weightG?: number
  feedBands?: readonly FeedAgeBand[]
  /** The editable lists (tags, medicines, preset amounts and durations), read from the database. */
  lists: Record<ListId, string[]>
  form: LogForm
  set: (patch: Partial<LogForm>) => void
  activityTypes: ActivityType[]
  vaccineTypes: VaccineType[]
  trackers?: TrackerDef[]
  onAddActivityType: (label: string) => Promise<ActivityType | undefined>
  onCreateTracker?: (input: NewTrackerInput) => Promise<TrackerDef | undefined>
  onAddVaccineType: (label: string) => Promise<VaccineType | undefined>
  onUnit: (u: Unit) => void
  timer: NursingTimer
  onTimer: (t: NursingTimer) => void
  asleep: boolean
  current?: SleepSession
  awakeSince?: number
  onToggleSleep: () => void
  /** The longest sleep, in hours, saved without a warning. */
  limitH: number
  /** Age advice on the Solids tab; a note only, never a reason to block Save. */
  solidsAdvice?: SolidsAdvice
  /** The pediatric red flags, to note black, red or white stool picked on a diaper. */
  redFlags?: readonly RedFlag[]
  onStartCourse: (input: MedCourseInput) => void
  tab: LogTab
  onTab: (t: LogTab) => void
  /** Whether nursing and pumping are both on, so Breastfeeding offers its Nursing | Pumping switch. */
  modeSwitch: boolean
  /** When each Log stopwatch (pump, activity) was started; absent while it is not running. */
  logTimers: Partial<Record<LogTimerKind, number>>
  onLogTimer: (kind: LogTimerKind, action: 'start' | 'cancel') => void
  /** The longest nursing, pump and activity entries, read from the database. */
  limits: LogLimits
  onHeadSteady?: () => void
  pastSleep: {
    fell: When | null
    woke: When | null
    fellAt: number | undefined
    wokeAt: number | undefined
    onFell: (value: When | null) => void
    onWoke: (value: When | null) => void
    agoChoices: number[]
    /** Changes after a save, so the fields start over. */
    round: number
  }
}

function CardTitle({ tone, icon, children }: Readonly<{ tone: 'lilac' | 'sage' | 'feed' | 'diaper' | 'sleep'; icon: ReactNode; children: ReactNode }>) {
  return (
    <h3>
      <span className={`round-icon ${tone} small`}>{icon}</span>
      {children}
    </h3>
  )
}

/** A row of one-choice chips. */
function Chips<T extends string | number>({ options, value, onPick, label }: Readonly<{ options: { value: T; label: string }[]; value: T | null; onPick: (value: T) => void; label?: string }>) {
  const buttons = options.map((o) => (
    <button key={o.value} type="button" aria-pressed={value === o.value} className={value === o.value ? 'chip on' : 'chip'} onClick={() => onPick(o.value)}>
      {o.label}
    </button>
  ))
  if (!label) return <div className="chips">{buttons}</div>
  return (
    <fieldset className="chips">
      <legend className="visually-hidden">{label}</legend>
      {buttons}
    </fieldset>
  )
}

function TextField({ label, value, onChange, placeholder, inputMode, maxLength }: Readonly<{ label: string; value: string; onChange: (value: string) => void; placeholder?: string; inputMode?: 'decimal' | 'numeric'; maxLength?: number }>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input inputMode={inputMode} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function NoteField({ form, set, placeholder }: Readonly<Pick<LogCardProps, 'form' | 'set'> & { placeholder?: string }>) {
  return (
    <label className="field">
      <span className="field-label">Optional note</span>
      <textarea rows={2} value={form.note} placeholder={placeholder} onChange={(e) => set({ note: e.target.value })} />
    </label>
  )
}

/** The box under a list for a choice that is not on it yet. */
function AddOwn({ label, placeholder, onAdd }: Readonly<{ label: string; placeholder: string; onAdd: (text: string) => Promise<boolean> }>) {
  const [text, setText] = useState('')
  return (
    <form
      className="row-field"
      onSubmit={(e) => {
        e.preventDefault()
        // A refused name stays in the box; App shows why in a toast.
        void onAdd(text).then((added) => added && setText(''))
      }}
    >
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={label} />
      <button type="submit" className="chip-button" disabled={!text.trim()}>
        Add
      </button>
    </form>
  )
}

function TagsCard({ title, options, form, set, placeholder }: Readonly<Pick<LogCardProps, 'form' | 'set'> & { title: string; options: string[]; placeholder: string }>) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>{title}</h3>
        <span className="muted small">Tap to toggle</span>
      </div>
      <TagChips options={options} value={form.tags} onChange={(tags) => set({ tags })} />
      <NoteField form={form} set={set} placeholder={placeholder} />
    </section>
  )
}

function sideNote(running: boolean, last: boolean): string {
  if (running) return 'Running'
  return last ? 'Last used side' : 'Ready'
}

function NursingSide({ side, timer, now, onTimer }: Readonly<{ side: Side; timer: NursingTimer; now: number; onTimer: (t: NursingTimer) => void }>) {
  const running = timer.running === side
  return (
    <div className={running ? 'side running' : 'side'}>
      <span className="side-label">{side === 'left' ? 'LEFT BREAST' : 'RIGHT BREAST'}</span>
      <span className="timer-num">{stopwatch(elapsed(timer, side, now))}</span>
      <button type="button" className={running ? 'pill primary' : 'pill quiet'} onClick={() => onTimer(toggle(timer, side, nowMs()))}>
        {running ? <PauseIcon width={20} height={20} /> : <PlayIcon width={20} height={20} />}
        {running ? 'Pause' : 'Start'}
      </button>
      <span className="side-note">{sideNote(running, lastSide(timer) === side)}</span>
    </div>
  )
}

const BREAST_MODES: { value: LogTab; label: string }[] = [
  { value: BREAST_TABS.nursing, label: 'Nursing' },
  { value: BREAST_TABS.pumping, label: 'Pumping' },
]

/** Nursing and pumping share the Breastfeeding tab; Pumping is its own Log tab inside. */
function BreastModeSwitch({ tab, onTab, modeSwitch }: Readonly<Pick<LogCardProps, 'tab' | 'onTab' | 'modeSwitch'>>) {
  if (!modeSwitch) return null
  return <Segmented variant="pills" label="Nursing or pumping" value={tab} onChange={onTab} options={BREAST_MODES} />
}

/** A Start/Stop stopwatch that keeps running when the screen is left; Stop fills the minutes box. */
function LogStopwatch({ kind, label, now, logTimers, onLogTimer, set, limits }: Readonly<Pick<LogCardProps, 'now' | 'logTimers' | 'onLogTimer' | 'set' | 'limits'> & { kind: LogTimerKind; label: string }>) {
  const startedAt = logTimers[kind]
  const running = startedAt !== undefined

  function stop() {
    if (startedAt === undefined) return
    const minutes = timerMinutes(startedAt, nowMs(), kind, limits)
    // Past the limit the box is left empty, not clamped, so a forgotten stopwatch never saves a wrong duration.
    set({ minutes: minutes === undefined ? '' : String(minutes) })
    onLogTimer(kind, 'cancel')
  }

  return (
    <div className={running ? 'side running' : 'side'}>
      <span className="side-label">{label}</span>
      <span className="timer-num">{stopwatch(running ? now - startedAt : 0)}</span>
      <button type="button" className={running ? 'pill primary' : 'pill quiet'} onClick={running ? stop : () => onLogTimer(kind, 'start')}>
        {running ? <StopIcon width={20} height={20} /> : <PlayIcon width={20} height={20} />}
        {running ? 'Stop' : 'Start'}
      </button>
    </div>
  )
}

/** Left and right minutes for a session that was not timed. The time below is when it started. */
function ManualNursing({ form, set }: Readonly<Pick<LogCardProps, 'form' | 'set'>>) {
  return (
    <details className="section-style">
      <summary>
        <span>
          <b>Enter manually</b>
          <small className="muted">An earlier session: minutes per side, then its start time below</small>
        </span>
      </summary>
      <TextField label="Left minutes" inputMode="numeric" value={form.leftMin} onChange={(leftMin) => set({ leftMin })} placeholder="10" />
      <TextField label="Right minutes" inputMode="numeric" value={form.rightMin} onChange={(rightMin) => set({ rightMin })} placeholder="8" />
    </details>
  )
}

function NursingCard({ baby, now, lists, form, set, timer, onTimer, tab, onTab, modeSwitch }: Readonly<LogCardProps>) {
  return (
    <>
      <BreastModeSwitch tab={tab} onTab={onTab} modeSwitch={modeSwitch} />
      <section className="card">
        <div className="card-head">
          <CardTitle tone="feed" icon={<BreastIcon />}>
            Nursing Stopwatch
          </CardTitle>
          <Badge tone="lilac">Total: {stopwatch(elapsed(timer, 'left', now) + elapsed(timer, 'right', now))}</Badge>
        </div>
        <div className="sides">
          <NursingSide side="left" timer={timer} now={now} onTimer={onTimer} />
          <NursingSide side="right" timer={timer} now={now} onTimer={onTimer} />
        </div>
        <div className="card-foot">
          <button type="button" className="chip-button" onClick={() => onTimer(switchSide(timer, nowMs()))}>
            <SwapIcon width={16} height={16} /> Switch Side
          </button>
          <button type="button" className="link muted" onClick={() => onTimer(EMPTY_TIMER)}>
            Reset Timers
          </button>
        </div>
        <ManualNursing form={form} set={set} />
      </section>

      <TagsCard title="Tags & notes" options={lists.feedTags} form={form} set={set} placeholder={`e.g. ${baby} latched well, drifted off quickly…`} />
    </>
  )
}

const other = (unit: Unit): Unit => (unit === 'oz' ? 'ml' : 'oz')

/** The same bottle in the other unit, rounded to what the stepper can show. */
function convert(amount: number, to: Unit, max: FeedMax): number {
  const raw = to === 'oz' ? Math.round((amount / OZ) * 2) / 2 : Math.round((amount * OZ) / 5) * 5
  return clampFeedAmount(raw, to, max)
}

function equivalent(amount: number | null, unit: Unit): string {
  if (amount === null) return `switch to ${unit === 'oz' ? 'mL' : 'oz'}`
  return unit === 'oz' ? `~${Math.round(amount * OZ)} ml` : `~${(amount / OZ).toFixed(1)} oz`
}

function shownAmount(amount: number | null, unit: Unit): string | number {
  if (amount === null) return '–'
  return unit === 'oz' ? amount.toFixed(1) : amount
}

function BottleStepper({ unit, suggested, form, set, onUnit }: Readonly<Pick<LogCardProps, 'unit' | 'form' | 'set' | 'onUnit'> & { suggested: number }>) {
  const feedMax = useFeedMax()
  const min = MIN_FEED[unit]
  const max = feedMax[unit]
  const step = (by: number) => set({ amount: clampFeedAmount((form.amount ?? suggested) + by, unit, feedMax) })

  function switchUnit() {
    if (form.amount !== null) set({ amount: convert(form.amount, other(unit), feedMax) })
    onUnit(other(unit))
  }

  return (
    <div className="stepper">
      <button type="button" aria-label="Less" disabled={form.amount !== null && form.amount <= min} onClick={() => step(-STEP[unit])}>
        <MinusIcon />
      </button>
      <div>
        <span className="stepper-num">
          {shownAmount(form.amount, unit)}
          <small>{unit === 'oz' ? 'oz' : 'mL'}</small>
        </span>
        <button type="button" className="unit-switch" onClick={switchUnit}>
          {equivalent(form.amount, unit)}
        </button>
      </div>
      <button type="button" aria-label="More" disabled={form.amount !== null && form.amount >= max} onClick={() => step(STEP[unit])}>
        <PlusIcon />
      </button>
    </div>
  )
}

function BottleCard({ baby, unit, ageWeeks, weightG, feedBands, lists, form, set, onUnit }: Readonly<LogCardProps>) {
  const feedMax = useFeedMax()
  const min = MIN_FEED[unit]
  const max = feedMax[unit]
  const guidance = feedGuidance({ ageWeeks, weightG, unit, bands: feedBands, max: feedMax })
  const presets = (unit === 'oz' ? lists.amountsOz : lists.amountsMl).map(Number).filter((v) => Number.isFinite(v) && v >= min && v <= max)
  return (
    <>
      <section className="card" data-tour="bottle-card">
        <div className="card-head">
          <CardTitle tone="feed" icon={<BottleIcon />}>
            Bottle Feed
          </CardTitle>
          <Segmented
            variant="mini"
            value={form.milk}
            onChange={(milk) => set({ milk })}
            options={[
              { value: 'breastmilk', label: 'Breast Milk' },
              { value: 'formula', label: 'Formula' },
            ]}
          />
        </div>
        <div className="presets">
          {presets.map((v) => (
            <button key={v} type="button" aria-pressed={form.amount === v} onClick={() => set({ amount: v })}>
              {v}
              {unit === 'oz' ? 'oz' : ''}
            </button>
          ))}
        </div>
        <BottleStepper unit={unit} suggested={guidance.suggested} form={form} set={set} onUnit={onUnit} />
        <p className="muted small">{guidance.note}</p>
      </section>

      <TagsCard title="Tags & notes" options={lists.feedTags} form={form} set={set} placeholder={`e.g. ${baby} burped twice, drifted off quickly…`} />
    </>
  )
}

function sleepLine(baby: string, asleep: boolean, from: number | undefined): string {
  if (from === undefined) return 'Tap Fell asleep, then pick the time'
  return asleep ? `${baby} fell asleep at ${clock(from)}` : `Up since ${clock(from)}`
}

const ASLEEP = { state: 'SLEEPING', button: 'pill sage wide', Icon: StopIcon, label: 'Woke up' }
const AWAKE = { state: 'AWAKE', button: 'pill primary wide', Icon: PlayIcon, label: 'Fell asleep' }

/** How long the baby has been asleep or up, and the button that changes it. */
function SleepNow({ baby, now, asleep, current, awakeSince, onToggleSleep }: Readonly<LogCardProps>) {
  const from = asleep ? current?.start : awakeSince
  const { state, button, Icon, label } = asleep ? ASLEEP : AWAKE
  return (
    <section className="card sleep-card">
      <p className="side-label">{state}</p>
      <span className="timer-num big">{from === undefined ? '00:00' : stopwatch(now - from)}</span>
      <p className="muted">{sleepLine(baby, asleep, from)}</p>
      <button type="button" className={button} onClick={onToggleSleep}>
        <Icon width={20} height={20} />
        {label}
      </button>
    </section>
  )
}

/** What the two times add up to, or why they cannot be saved. */
function PastSleepLength({ fellAt, wokeAt, now, limitH }: Readonly<{ fellAt: number | undefined; wokeAt: number | undefined; now: number; limitH: number }>) {
  const entered = fellAt !== undefined && wokeAt !== undefined
  const ok = entered && sleepRangeOk(fellAt, wokeAt, now)
  return (
    <>
      {ok && <p className="muted">{duration(wokeAt! - fellAt!)} of sleep</p>}
      {entered && !ok && (
        <p className="field-error" role="alert">
          Wake-up has to be after falling asleep, and not in the future.
        </p>
      )}
      <SleepWarning text={ok ? sleepLengthWarning(fellAt, wokeAt, limitH) : undefined} />
    </>
  )
}

function SleepCards(p: Readonly<LogCardProps>) {
  const { fell, woke, fellAt, wokeAt, onFell, onWoke, agoChoices, round } = p.pastSleep
  return (
    <>
      <SleepNow {...p} />
      <section className="card">
        <div className="card-head">
          <CardTitle tone="sleep" icon={<ClockIcon />}>
            Add a past sleep
          </CardTitle>
        </div>
        <WhenField key={`fell-${round}`} label="Fell asleep" value={fell} at={fellAt} now={p.now} onChange={onFell} />
        <WhenField key={`woke-${round}`} label="Woke up" value={woke} at={wokeAt} now={p.now} onChange={onWoke} ago={agoChoices} anyDay />
        <PastSleepLength fellAt={fellAt} wokeAt={wokeAt} now={p.now} limitH={p.limitH} />
      </section>
    </>
  )
}

const isDirty = (contents: LogForm['contents']): boolean => contents === 'dirty' || contents === 'both'

function StoolFlagNote({ flag }: Readonly<{ flag: RedFlag | undefined }>) {
  if (!flag) return null
  const source = SOURCES[flag.source]
  return (
    <p className="hint" role="note">
      {flag.say}{' '}
      <a href={source.url} target="_blank" rel="noopener noreferrer">
        {source.org}
      </a>
    </p>
  )
}

/** One row of poop chips; tapping the chosen one again clears it. */
function StoolRow({ label, options, value, onPick }: Readonly<{ label: string; options: string[]; value: string; onPick: (value: string) => void }>) {
  return (
    <div>
      <span className="field-label">{label}</span>
      <Chips label={label} options={options.map((o) => ({ value: o, label: o }))} value={value} onPick={(v) => onPick(v === value ? '' : v)} />
    </div>
  )
}

function StoolDetails({ lists, form, set, ageWeeks, redFlags }: Readonly<Pick<LogCardProps, 'lists' | 'form' | 'set' | 'ageWeeks' | 'redFlags'>>) {
  return (
    <>
      <StoolRow label="Colour" options={lists.stoolColors} value={form.stoolColor} onPick={(stoolColor) => set({ stoolColor })} />
      <StoolRow label="Consistency" options={lists.stoolTextures} value={form.stoolTexture} onPick={(stoolTexture) => set({ stoolTexture })} />
      <StoolFlagNote flag={stoolFlag(form, ageWeeks, redFlags)} />
    </>
  )
}

function DiaperCard({ lists, form, set, ageWeeks, redFlags }: Readonly<LogCardProps>) {
  const contents = useChoices('diaperContents')
  return (
    <>
      <section className="card">
        <div className="card-head">
          <CardTitle tone="diaper" icon={<DiaperIcon />}>
            Diaper Change
          </CardTitle>
        </div>
        <div className="choice-grid">
          {contents.map((c) => (
            <button key={c.value} type="button" aria-pressed={form.contents === c.value} onClick={() => set({ contents: c.value as LogForm['contents'] })}>
              {c.label}
            </button>
          ))}
        </div>
        {isDirty(form.contents) && <StoolDetails lists={lists} form={form} set={set} ageWeeks={ageWeeks} redFlags={redFlags} />}
      </section>
      <TagsCard title="Details" options={lists.diaperTags} form={form} set={set} placeholder="e.g. Mild redness, applied cream" />
    </>
  )
}

const COURSE_DEFAULT_DAYS = '10'
const COURSE_DEFAULT_PER_DAY = '3'
const COURSE_PER_DAY_OPTIONS = ['1', '2', '3', '4'].map((n) => ({ value: n, label: `${n}×` }))

/** Starts a course for the medicine and dose typed above: days, doses a day and a note such as "with food". */
function CourseStart({ form, onStartCourse }: Readonly<Pick<LogCardProps, 'form' | 'onStartCourse'>>) {
  const [days, setDays] = useState(COURSE_DEFAULT_DAYS)
  const [perDay, setPerDay] = useState(COURSE_DEFAULT_PER_DAY)
  const [note, setNote] = useState('')
  const dose = Number(form.dose)
  const length = Number(days)
  const ready = form.med.trim().length > 0 && Number.isInteger(length) && length >= 1 && length <= MAX_COURSE_DAYS

  return (
    <details className="section-style">
      <summary>
        <span>
          <b>Start a prescription course</b>
          <small className="muted">Reminders for each dose and a card on Today. Uses the medicine and dose above.</small>
        </span>
      </summary>
      <TextField label={`Days (1 to ${MAX_COURSE_DAYS})`} inputMode="numeric" value={days} onChange={setDays} />
      <Segmented variant="pills" label="Doses a day" value={perDay} onChange={setPerDay} options={COURSE_PER_DAY_OPTIONS} />
      <TextField label="Note (optional)" value={note} onChange={setNote} placeholder="with food" />
      <button
        type="button"
        className="pill primary"
        disabled={!ready}
        onClick={() => onStartCourse({ name: form.med, doseMl: dose > 0 ? dose : undefined, days: length, perDay: Number(perDay), note })}
      >
        Start course and log dose 1
      </button>
    </details>
  )
}

function MedCard({ lists, form, set, onStartCourse }: Readonly<LogCardProps>) {
  return (
    <section className="card">
      <div className="card-head">
        <CardTitle tone="lilac" icon={<PillIcon />}>
          Medicine
        </CardTitle>
      </div>
      <Chips options={lists.meds.map((m) => ({ value: m, label: m }))} value={form.med} onPick={(med) => set({ med })} />
      <TextField label="Name" value={form.med} onChange={(med) => set({ med })} />
      <TextField label="Dose in ml (optional)" inputMode="decimal" value={form.dose} onChange={(dose) => set({ dose })} placeholder="2.5" />
      <NoteField form={form} set={set} placeholder="e.g. Temp 100.2°F before dose" />
      <CourseStart form={form} onStartCourse={onStartCourse} />
    </section>
  )
}

const MEASURE_CHOICES: { value: MeasureType; label: string }[] = [
  { value: MEASURE.minutes, label: 'Minutes' },
  { value: MEASURE.count, label: 'Count' },
  { value: 'number', label: 'Number' },
  { value: 'done', label: 'Done' },
]

function PresetValues({ values, current, unitSuffix, onPick, tracker }: Readonly<PresetValuesProps>) {
  const temperatureTint = useTemperatureTint()
  if (values.length === 0) return null
  return (
    <div className={tracker?.unit ? 'presets with-unit' : 'presets'}>
      {values.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={current === String(v)}
          onClick={() => onPick(String(v))}
          {...tintProps(temperatureTint({ trackerId: tracker?.id, value: v, unit: tracker?.unit }), `${v}${unitSuffix}`)}
        >
          {v}
          {unitSuffix}
        </button>
      ))}
    </div>
  )
}

function MeasureInputs({
  selected,
  measure,
  form,
  set,
}: Readonly<{
  selected: Pick<TrackerDef, 'id' | 'measure' | 'unit' | 'quick'> | undefined
  measure: 'count' | 'number'
  form: LogForm
  set: (patch: Partial<LogForm>) => void
}>) {
  const isCount = measure === MEASURE.count
  const fallbackPresets = isCount ? [1, 2, 3, 5] : []
  const presets = selected && selected.quick.length > 0 ? selected.quick : fallbackPresets
  const unit = selected?.unit ?? ''
  const reading = plausibleReading(form.trackValue)
  const baseLabel = isCount ? 'Count' : 'Value'
  const label = unit ? `${baseLabel} (${unit})` : baseLabel
  return (
    <>
      <PresetValues values={presets} current={form.trackValue} unitSuffix={unit ? ` ${unit}` : ''} onPick={(trackValue) => set({ trackValue })} tracker={selected} />
      <div className="field-with-badge">
        <TextField label={label} inputMode={isCount ? 'numeric' : 'decimal'} value={form.trackValue} onChange={(trackValue) => set({ trackValue })} placeholder={isCount ? '1' : '0'} />
        {reading !== undefined && <TemperatureBadge trackerId={selected?.id} value={reading} unit={unit} />}
      </div>
    </>
  )
}

function ActivityInputs({
  selected,
  durations,
  form,
  set,
}: Readonly<{
  selected: Pick<TrackerDef, 'id' | 'measure' | 'unit' | 'quick'> | undefined
  durations: readonly number[]
  form: LogForm
  set: (patch: Partial<LogForm>) => void
}>) {
  const measure = selected?.measure ?? MEASURE.minutes
  if (measure === MEASURE.done) return <p className="muted small">Logs as done.</p>
  if (measure === MEASURE.minutes) {
    const presets = selected && selected.quick.length > 0 ? selected.quick : durations
    return (
      <>
        <PresetValues values={presets} current={form.minutes} unitSuffix="m" onPick={(minutes) => set({ minutes })} />
        <TextField label="Minutes (optional)" inputMode="numeric" value={form.minutes} onChange={(minutes) => set({ minutes })} placeholder="5" />
      </>
    )
  }
  return <MeasureInputs selected={selected} measure={measure} form={form} set={set} />
}

function ActivityCard({ lists, form, set, activityTypes, trackers, onAddActivityType, onCreateTracker, now, logTimers, onLogTimer, limits }: Readonly<LogCardProps>) {
  const [measure, setMeasure] = useState<MeasureType>(MEASURE.minutes)
  const items = trackers
    ? trackers.filter((t) => t.state === 'active')
    : activityTypes.map((t) => ({ id: t.id, label: t.label, measure: MEASURE.minutes, unit: '', quick: [] as number[] }))
  const selected = items.find((t) => t.id === form.activity)

  return (
    <section className="card">
      <div className="card-head">
        <CardTitle tone="sage" icon={<FaceIcon />}>
          Activity
        </CardTitle>
      </div>
      <Chips options={items.map((t) => ({ value: t.id, label: t.label }))} value={form.activity} onPick={(activity) => set({ activity, trackValue: '' })} />
      {(selected?.measure ?? MEASURE.minutes) === MEASURE.minutes && <LogStopwatch kind="activity" label="TIMER" now={now} logTimers={logTimers} onLogTimer={onLogTimer} set={set} limits={limits} />}
      <ActivityInputs selected={selected} durations={lists.durations.map(Number)} form={form} set={set} />
      <NoteField form={form} set={set} placeholder="e.g. Lifted her head the whole time" />
      {onCreateTracker && <Segmented variant="pills" label="New tracker type" value={measure} onChange={setMeasure} options={MEASURE_CHOICES} />}
      <AddOwn
        label="New activity"
        placeholder="Add your own, e.g. Music time"
        onAdd={async (text) => {
          const added = onCreateTracker ? await onCreateTracker({ label: text, measure }) : await onAddActivityType(text)
          if (added) set({ activity: added.id, trackValue: '' })
          return added !== undefined
        }}
      />
    </section>
  )
}

function PumpCard({ unit, form, set, now, logTimers, onLogTimer, limits, tab, onTab, modeSwitch }: Readonly<LogCardProps>) {
  const pumpSides = useChoices('side').map((c) => ({ value: c.value as NonNullable<LogForm['pumpSide']>, label: c.label }))
  return (
    <>
    <BreastModeSwitch tab={tab} onTab={onTab} modeSwitch={modeSwitch} />
    <section className="card">
      <div className="card-head">
        <CardTitle tone="lilac" icon={<PumpIcon />}>
          Pumping
        </CardTitle>
      </div>
      <TextField label={`Amount (${unit})`} inputMode="decimal" value={form.pumpAmount} onChange={(pumpAmount) => set({ pumpAmount })} placeholder={unit === 'oz' ? '4' : '120'} />
      <Chips options={pumpSides} value={form.pumpSide} onPick={(side) => set({ pumpSide: form.pumpSide === side ? null : side })} />
      <LogStopwatch kind="pump" label="PUMPING" now={now} logTimers={logTimers} onLogTimer={onLogTimer} set={set} limits={limits} />
      <TextField label="Minutes (optional)" inputMode="numeric" value={form.minutes} onChange={(minutes) => set({ minutes })} placeholder="20" />
      <NoteField form={form} set={set} />
    </section>
    </>
  )
}

function GrowthCard({ unit, form, set }: Readonly<LogCardProps>) {
  return (
    <section className="card">
      <div className="card-head">
        <CardTitle tone="sage" icon={<RulerIcon />}>
          Growth
        </CardTitle>
      </div>
      <MeasureFields text={form.growth} units={bodyUnits(unit)} onChange={(growth) => set({ growth })} />
      <NoteField form={form} set={set} placeholder="At the pediatrician, after a feed…" />
    </section>
  )
}

const DOSES = [1, 2, 3, 4, 5].map((n) => ({ value: n, label: `Dose ${n}` }))

function VaccineCard({ form, set, vaccineTypes, onAddVaccineType }: Readonly<LogCardProps>) {
  return (
    <section className="card">
      <div className="card-head">
        <CardTitle tone="sage" icon={<PillIcon />}>
          Vaccine given
        </CardTitle>
      </div>
      <Chips options={vaccineTypes.map((t) => ({ value: t.id, label: t.label }))} value={form.vaccine} onPick={(vaccine) => set({ vaccine })} />
      <Chips label="Dose number (optional)" options={DOSES} value={form.vaccineDose} onPick={(dose) => set({ vaccineDose: form.vaccineDose === dose ? null : dose })} />
      <TextField label="Where (optional)" value={form.place} maxLength={80} onChange={(place) => set({ place })} placeholder="Dr Lee's office" />
      <TextField label="Lot number (optional)" value={form.lot} maxLength={40} onChange={(lot) => set({ lot })} />
      <NoteField form={form} set={set} placeholder="Slight fever that evening…" />
      <p className="muted small">This is your own record. Ask your pediatrician what is due.</p>
      <AddOwn
        label="New vaccine"
        placeholder="Add your own, e.g. Yellow fever"
        onAdd={async (text) => {
          const added = await onAddVaccineType(text)
          if (added) set({ vaccine: added.id })
          return added !== undefined
        }}
      />
    </section>
  )
}

function NoteCard({ form, set }: Readonly<LogCardProps>) {
  return (
    <section className="card">
      <label className="field">
        <span className="field-label">Note</span>
        <textarea rows={4} value={form.note} onChange={(e) => set({ note: e.target.value })} placeholder="Rash on left cheek, extra fussy after lunch…" />
      </label>
      <NotePhotoPicker photoId={form.photo} onPhoto={(photo) => set({ photo })} />
    </section>
  )
}

const SOLIDS_PLACEHOLDER = 'Mashed pear, two spoons…'

function SolidsCard({ form, set, solidsAdvice, onHeadSteady }: Readonly<LogCardProps>) {
  const source = solidsAdvice ? SOURCES[solidsAdvice.source] : undefined
  return (
    <section className="card">
      <label className="field">
        <span className="field-label">What did they try</span>
        <textarea rows={3} value={form.note} onChange={(e) => set({ note: e.target.value })} placeholder={SOLIDS_PLACEHOLDER} />
      </label>
      {solidsAdvice && source && (
        <p className="hint" role="note">
          {solidsAdvice.text}{' '}
          <a href={source.url} target="_blank" rel="noopener noreferrer">
            {source.org}
          </a>
        </p>
      )}
      {solidsAdvice?.id === 'headControl' && onHeadSteady && (
        <button type="button" className="pill quiet" onClick={onHeadSteady}>
          Head is steady
        </button>
      )}
    </section>
  )
}

const CARDS: Record<LogTab, (props: Readonly<LogCardProps>) => ReactNode> = {
  feed: BottleCard,
  breast: NursingCard,
  sleep: SleepCards,
  diaper: DiaperCard,
  med: MedCard,
  activity: ActivityCard,
  pump: PumpCard,
  growth: GrowthCard,
  vaccine: VaccineCard,
  note: NoteCard,
  solids: SolidsCard,
}

/** The cards for the chosen tab. */
export function LogCards(props: Readonly<LogCardProps>) {
  const Cards = CARDS[props.tab]
  return <Cards {...props} />
}

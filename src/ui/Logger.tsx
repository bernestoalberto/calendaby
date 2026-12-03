import type { ListId } from '../domain/options'
import { useState } from 'react'
import type { ActivityType } from '../domain/activities'
import type { DraftEvent } from '../domain/events'
import type { VaccineType } from '../domain/vaccines'
import { resolveWhen, type When } from '../domain/when'
import { bodyUnits, EMPTY_MEASURE_TEXT, hasMeasure, measureDraft, type MeasureText } from '../domain/growth'
import { elapsed, lastSide, nursingDraft, switchSide, toggle, EMPTY_TIMER, type NursingTimer, type Side } from '../domain/nursing'
import type { SleepSession } from '../domain/summary'
import { Badge, Segmented, TagChips } from './controls'
import {
  BottleIcon,
  BreastIcon,
  CheckIcon,
  ClockIcon,
  DiaperIcon,
  FaceIcon,
  MinusIcon,
  MoonIcon,
  NoteIcon,
  PauseIcon,
  PillIcon,
  PlayIcon,
  PlusIcon,
  PumpIcon,
  RulerIcon,
  StopIcon,
  SwapIcon,
} from './icons'
import { clock } from './kinds'
import { MeasureFields } from './MeasureFields'
import { duration, OZ, stopwatch, type Unit } from './time'
import { WhenField } from './WhenField'

// Kept out of render so the component stays pure.
const nowMs = () => Date.now()

export type LogTab = 'feed' | 'breast' | 'sleep' | 'diaper' | 'med' | 'note' | 'activity' | 'pump' | 'growth' | 'vaccine'

const STEP = { oz: 0.5, ml: 10 }
const MAX = { oz: 12, ml: 360 }

interface Props {
  baby: string
  now: number
  unit: Unit
  activityTypes: ActivityType[]
  vaccineTypes: VaccineType[]
  /** The editable lists (tags, medicines, preset amounts and durations), read from the database. */
  lists: Record<ListId, string[]>
  on: (feature: string) => boolean
  onAddActivityType: (label: string) => Promise<ActivityType | undefined>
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
}

/** A whole number of minutes, or undefined when the box is empty or not a positive number. */
function toMinutes(value: string): number | undefined {
  const n = Math.round(Number(value))
  return value.trim() !== '' && n > 0 ? n : undefined
}

function withNote(tags: string[], note: string): { note?: string } {
  const text = [tags.join(', '), note.trim()].filter(Boolean).join('. ')
  return text ? { note: text } : {}
}

export function Logger(p: Props) {
  const [when, setWhen] = useState<When | null>(null)
  const [fell, setFell] = useState<When | null>(null)
  const [woke, setWoke] = useState<When | null>(null)
  // Remounts the time fields after a save, so none stays on "Another day".
  const [round, setRound] = useState(0)
  const [tags, setTags] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [milk, setMilk] = useState<'breastmilk' | 'formula'>('breastmilk')
  const [amount, setAmount] = useState<number | null>(null)
  const [contents, setContents] = useState<'wet' | 'dirty' | 'both' | null>(null)
  const presets = (p.unit === 'oz' ? p.lists.amountsOz : p.lists.amountsMl).map(Number)
  const middle = presets[Math.floor(presets.length / 2)] ?? STEP[p.unit]
  const [med, setMed] = useState(p.lists.meds[0] ?? '')
  const [dose, setDose] = useState('')
  const [activity, setActivity] = useState(p.activityTypes[0]?.id ?? '')
  const [minutes, setMinutes] = useState('')
  const [newActivity, setNewActivity] = useState('')
  const [pumpAmount, setPumpAmount] = useState('')
  const [pumpSide, setPumpSide] = useState<'left' | 'right' | 'both' | null>(null)
  const [growth, setGrowth] = useState<MeasureText>(EMPTY_MEASURE_TEXT)
  const [vaccine, setVaccine] = useState('')
  const [vaccineDose, setVaccineDose] = useState<number | null>(null)
  const [place, setPlace] = useState('')
  const [lot, setLot] = useState('')
  const [newVaccine, setNewVaccine] = useState('')
  const chosenVaccine = p.vaccineTypes.find((t) => t.id === vaccine)
  const units = bodyUnits(p.unit)

  const nursing = nursingDraft(p.timer, p.now)
  const agoChoices = p.lists.sleepAgo.map(Number)
  const stopwatchStart = p.tab === 'breast' ? nursing?.at : undefined
  const { at, fellAt, wokeAt, rangeOk } = times(p.now)

  /** What the chosen times mean at `now`: the render uses the screen's clock, Save the real one. */
  function times(now: number) {
    const wokeAt = resolveWhen(woke, now)
    const before = wokeAt ?? now
    // Falling asleep is read back from the wake-up, so an overnight sleep needs no date.
    const fellAt = fell ? resolveWhen(fell, now, { day: before, notAfter: before }) : undefined
    return {
      at: when === null && stopwatchStart !== undefined ? stopwatchStart : resolveWhen(when, now),
      fellAt,
      wokeAt,
      rangeOk: fellAt !== undefined && wokeAt !== undefined && wokeAt > fellAt && wokeAt <= now + 60_000,
    }
  }

  function reset() {
    setTags([])
    setNote('')
    setAmount(null)
    setContents(null)
    setDose('')
    setMinutes('')
    setPumpAmount('')
    setPumpSide(null)
    setGrowth(EMPTY_MEASURE_TEXT)
    setVaccine('')
    setVaccineDose(null)
    setPlace('')
    setLot('')
    setWhen(null)
    setFell(null)
    setWoke(null)
    setRound((n) => n + 1)
  }

  function switchTab(t: LogTab) {
    reset()
    p.onTab(t)
  }

  function save() {
    const { at, fellAt, wokeAt, rangeOk } = times(nowMs())
    if (at === undefined) return
    const extra = withNote(tags, note)
    const drafts: DraftEvent[] = []
    if (p.tab === 'feed') {
      if (amount !== null) {
        const amountMl = Math.round(p.unit === 'oz' ? amount * OZ : amount)
        drafts.push({ kind: 'feed', at, method: 'bottle', milk, amountMl: amountMl > 0 ? amountMl : undefined, ...extra })
      }
    }
    if (p.tab === 'breast' && nursing) {
      drafts.push({ ...nursing, at, ...extra })
      p.onTimer(EMPTY_TIMER)
    }
    if (p.tab === 'sleep' && rangeOk && fellAt !== undefined && wokeAt !== undefined) {
      drafts.push({ kind: 'sleep', at: fellAt, phase: 'start' }, { kind: 'sleep', at: wokeAt, phase: 'end', ...extra })
    }
    if (p.tab === 'diaper' && contents) drafts.push({ kind: 'diaper', at, contents, ...extra })
    if (p.tab === 'med') {
      const d = Number(dose)
      drafts.push({ kind: 'med', at, name: med.toLowerCase(), doseMl: d > 0 && d <= 50 ? d : undefined, ...withNote([], note) })
    }
    if (p.tab === 'note' && note.trim()) drafts.push({ kind: 'note', at, note: note.trim() })
    if (p.tab === 'activity' && activity) {
      drafts.push({ kind: 'activity', at, type: activity, durationMin: toMinutes(minutes), ...withNote([], note) })
    }
    if (p.tab === 'pump') {
      const value = Number(pumpAmount)
      const amountMl = value > 0 ? Math.round(p.unit === 'oz' ? value * OZ : value) : undefined
      drafts.push({ kind: 'pump', at, amountMl, side: pumpSide ?? undefined, durationMin: toMinutes(minutes), ...withNote([], note) })
    }
    if (p.tab === 'growth' && hasMeasure(growth, units)) drafts.push({ kind: 'measure', at, ...measureDraft(growth, units), ...withNote([], note) })
    if (p.tab === 'vaccine' && chosenVaccine) {
      drafts.push({
        kind: 'vaccine',
        at,
        vaccineId: chosenVaccine.id,
        label: chosenVaccine.label,
        dose: vaccineDose ?? undefined,
        place: place.trim() || undefined,
        lot: lot.trim() || undefined,
        ...withNote([], note),
      })
    }
    if (drafts.length) p.onSave(drafts)
    reset()
  }

  const filled =
    (p.tab === 'feed' && amount !== null) ||
    (p.tab === 'breast' && nursing !== undefined) ||
    (p.tab === 'sleep' && rangeOk) ||
    (p.tab === 'diaper' && contents !== null) ||
    (p.tab === 'med' && med.trim() !== '') ||
    (p.tab === 'note' && note.trim() !== '') ||
    (p.tab === 'activity' && activity !== '') ||
    (p.tab === 'pump' && (Number(pumpAmount) > 0 || toMinutes(minutes) !== undefined)) ||
    (p.tab === 'growth' && hasMeasure(growth, units)) ||
    (p.tab === 'vaccine' && chosenVaccine !== undefined)
  const canSave = filled && at !== undefined

  const saveLabel = { feed: 'Save Bottle', breast: 'Save Nursing', sleep: 'Save Sleep', diaper: 'Save Diaper', med: 'Save Medicine', note: 'Save Note', activity: 'Save Activity', pump: 'Save Pump', growth: 'Save Growth', vaccine: 'Save Vaccine' }[p.tab]
  const awake = p.awakeSince !== undefined ? `Awake ${duration(p.now - p.awakeSince)}` : undefined

  return (
    <div className="stack logger">
      <div className="logger-head">
        <span className="round-icon lilac big">
          <MoonIcon />
        </span>
        <div>
          <h2>
            Quick Logger{' '}
            {p.asleep && p.current ? (
              <Badge tone="sage">Asleep {duration(p.now - p.current.start)}</Badge>
            ) : awake ? (
              <Badge tone="sage">{awake}</Badge>
            ) : null}
          </h2>
          <p>{p.baby}</p>
        </div>
      </div>

      <div className="tab-scroll">
        <Segmented
          variant="pills"
          label="What to log"
          value={p.tab}
          onChange={switchTab}
          options={[
            { value: 'feed', label: <><BottleIcon width={18} height={18} /> Bottle</> },
            { value: 'breast', label: <><BreastIcon width={18} height={18} /> Breast</> },
            { value: 'diaper', label: <><DiaperIcon width={18} height={18} /> Diaper</> },
            { value: 'sleep', label: <><MoonIcon width={18} height={18} /> Sleep</> },
            { value: 'med', label: <><PillIcon width={18} height={18} /> Meds &amp; Health</> },
            ...(p.on('activities') ? [{ value: 'activity' as const, label: <><FaceIcon width={18} height={18} /> Tummy &amp; Play</> }] : []),
            ...(p.on('pumping') ? [{ value: 'pump' as const, label: <><PumpIcon width={18} height={18} /> Pump</> }] : []),
            ...(p.on('growth') ? [{ value: 'growth' as const, label: <><RulerIcon width={18} height={18} /> Growth</> }] : []),
            ...(p.on('vaccines') ? [{ value: 'vaccine' as const, label: <><PillIcon width={18} height={18} /> Vaccines</> }] : []),
            { value: 'note', label: <><NoteIcon width={18} height={18} /> Note</> },
          ]}
        />
      </div>

      {p.tab !== 'sleep' && (
        <section className="card">
          <WhenField
            key={round}
            label={p.tab === 'breast' ? 'Started' : 'Time'}
            value={when}
            at={at}
            now={p.now}
            onChange={setWhen}
            ago={agoChoices}
            untouched={stopwatchStart !== undefined ? 'Stopwatch start' : 'Now'}
            anyDay
          />
        </section>
      )}

      {p.tab === 'breast' && (
        <>
          <section className="card">
            <div className="card-head">
              <h3>
                <span className="round-icon lilac small">
                  <BreastIcon />
                </span>
                Nursing Stopwatch
              </h3>
              <Badge tone="lilac">Total: {stopwatch(elapsed(p.timer, 'left', p.now) + elapsed(p.timer, 'right', p.now))}</Badge>
            </div>
            <div className="sides">
              {(['left', 'right'] as Side[]).map((side) => {
                const running = p.timer.running === side
                const last = lastSide(p.timer) === side
                return (
                  <div key={side} className={running ? 'side running' : 'side'}>
                    <span className="side-label">{side === 'left' ? 'LEFT BREAST' : 'RIGHT BREAST'}</span>
                    <span className="timer-num">{stopwatch(elapsed(p.timer, side, p.now))}</span>
                    <button type="button" className={running ? 'pill primary' : 'pill quiet'} onClick={() => p.onTimer(toggle(p.timer, side, nowMs()))}>
                      {running ? <PauseIcon width={20} height={20} /> : <PlayIcon width={20} height={20} />}
                      {running ? 'Pause' : 'Start'}
                    </button>
                    <span className="side-note">{running ? 'Running' : last ? 'Last used side' : 'Ready'}</span>
                  </div>
                )
              })}
            </div>
            <div className="card-foot">
              <button type="button" className="chip-button" onClick={() => p.onTimer(switchSide(p.timer, nowMs()))}>
                <SwapIcon width={16} height={16} /> Switch Side
              </button>
              <button type="button" className="link muted" onClick={() => p.onTimer(EMPTY_TIMER)}>
                Reset Timers
              </button>
            </div>
          </section>

          <TagsCard title="Symptoms & Tags" options={p.lists.feedTags} tags={tags} onTags={setTags} note={note} onNote={setNote} placeholder={`e.g. ${p.baby} latched well, drifted off quickly…`} />
        </>
      )}

      {p.tab === 'feed' && (
        <>
          <section className="card">
            <div className="card-head">
              <h3>
                <span className="round-icon sage small">
                  <BottleIcon />
                </span>
                Bottle Feed
              </h3>
              <Segmented
                variant="mini"
                value={milk}
                onChange={setMilk}
                options={[
                  { value: 'breastmilk', label: 'Breast Milk' },
                  { value: 'formula', label: 'Formula' },
                ]}
              />
            </div>
            <div className="stepper">
              <button type="button" aria-label="Less" onClick={() => setAmount((a) => Math.max(0, (a ?? middle) - STEP[p.unit]))}>
                <MinusIcon />
              </button>
              <div>
                <span className="stepper-num">
                  {amount === null ? '–' : p.unit === 'oz' ? amount.toFixed(1) : amount}
                  <small>{p.unit === 'oz' ? 'oz' : 'mL'}</small>
                </span>
                <button type="button" className="unit-switch" onClick={() => {
                  const next = p.unit === 'oz' ? 'ml' : 'oz'
                  if (amount !== null) setAmount(next === 'oz' ? Math.round((amount / OZ) * 2) / 2 : Math.round((amount * OZ) / 5) * 5)
                  p.onUnit(next)
                }}>
                  {amount === null
                    ? `switch to ${p.unit === 'oz' ? 'mL' : 'oz'}`
                    : p.unit === 'oz'
                      ? `~${Math.round(amount * OZ)} ml`
                      : `~${(amount / OZ).toFixed(1)} oz`}
                </button>
              </div>
              <button type="button" aria-label="More" onClick={() => setAmount((a) => Math.min(MAX[p.unit], (a ?? middle) + STEP[p.unit]))}>
                <PlusIcon />
              </button>
            </div>
            <div className="presets">
              {presets.map((v) => (
                <button key={v} type="button" aria-pressed={amount === v} onClick={() => setAmount(v)}>
                  {v}
                  {p.unit === 'oz' ? 'oz' : ''}
                </button>
              ))}
            </div>
          </section>

          <TagsCard title="Symptoms & Tags" options={p.lists.feedTags} tags={tags} onTags={setTags} note={note} onNote={setNote} placeholder={`e.g. ${p.baby} burped twice, drifted off quickly…`} />
        </>
      )}

      {p.tab === 'sleep' && (
        <>
          <section className="card sleep-card">
            <p className="side-label">{p.asleep ? 'SLEEPING' : 'AWAKE'}</p>
            <span className="timer-num big">
              {p.asleep && p.current ? stopwatch(p.now - p.current.start) : p.awakeSince !== undefined ? stopwatch(p.now - p.awakeSince) : '00:00'}
            </span>
            <p className="muted">
              {p.asleep && p.current ? `${p.baby} fell asleep at ${clock(p.current.start)}` : p.awakeSince !== undefined ? `Up since ${clock(p.awakeSince)}` : `Tap Fell asleep, then pick the time`}
            </p>
            <button type="button" className={p.asleep ? 'pill sage wide' : 'pill primary wide'} onClick={p.onToggleSleep}>
              {p.asleep ? <StopIcon width={20} height={20} /> : <PlayIcon width={20} height={20} />}
              {p.asleep ? 'Woke up' : 'Fell asleep'}
            </button>
          </section>
          <section className="card">
            <div className="card-head">
              <h3>
                <span className="round-icon lilac small">
                  <ClockIcon />
                </span>
                Add a past sleep
              </h3>
            </div>
            <WhenField key={`fell-${round}`} label="Fell asleep" value={fell} at={fellAt} now={p.now} onChange={setFell} />
            <WhenField key={`woke-${round}`} label="Woke up" value={woke} at={wokeAt} now={p.now} onChange={setWoke} ago={agoChoices} anyDay />
            {fellAt !== undefined && wokeAt !== undefined && !rangeOk && (
              <p className="field-error" role="alert">
                Wake-up has to be after falling asleep, and not in the future.
              </p>
            )}
            {rangeOk && fellAt !== undefined && wokeAt !== undefined && <p className="muted">{duration(wokeAt - fellAt)} of sleep</p>}
          </section>
        </>
      )}

      {p.tab === 'diaper' && (
        <>
          <section className="card">
            <div className="card-head">
              <h3>
                <span className="round-icon sage small">
                  <DiaperIcon />
                </span>
                Diaper Change
              </h3>
            </div>
            <div className="choice-grid">
              {(['wet', 'dirty', 'both'] as const).map((c) => (
                <button key={c} type="button" aria-pressed={contents === c} onClick={() => setContents(c)}>
                  {c === 'both' ? 'Wet & Dirty' : c === 'wet' ? 'Wet' : 'Dirty'}
                </button>
              ))}
            </div>
          </section>
          <TagsCard title="Details" options={p.lists.diaperTags} tags={tags} onTags={setTags} note={note} onNote={setNote} placeholder="e.g. Mild redness, applied cream" />
        </>
      )}

      {p.tab === 'med' && (
        <section className="card">
          <div className="card-head">
            <h3>
              <span className="round-icon lilac small">
                <PillIcon />
              </span>
              Medicine
            </h3>
          </div>
          <div className="chips">
            {p.lists.meds.map((m) => (
              <button key={m} type="button" aria-pressed={med === m} className={med === m ? 'chip on' : 'chip'} onClick={() => setMed(m)}>
                {m}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Name</span>
            <input value={med} onChange={(e) => setMed(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Dose in ml (optional)</span>
            <input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="2.5" />
          </label>
          <label className="field">
            <span className="field-label">Optional note</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Temp 100.2°F before dose" />
          </label>
        </section>
      )}

      {p.tab === 'activity' && (
        <section className="card">
          <div className="card-head">
            <h3>
              <span className="round-icon sage small">
                <FaceIcon />
              </span>
              Activity
            </h3>
          </div>
          <div className="chips">
            {p.activityTypes.map((t) => (
              <button key={t.id} type="button" aria-pressed={activity === t.id} className={activity === t.id ? 'chip on' : 'chip'} onClick={() => setActivity(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="presets">
            {p.lists.durations.map(Number).map((m) => (
              <button key={m} type="button" aria-pressed={minutes === String(m)} onClick={() => setMinutes(String(m))}>
                {m}m
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Minutes (optional)</span>
            <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="5" />
          </label>
          <label className="field">
            <span className="field-label">Optional note</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Lifted her head the whole time" />
          </label>
          <form
            className="row-field"
            onSubmit={(e) => {
              e.preventDefault()
              void p.onAddActivityType(newActivity).then((added) => {
                if (added) setActivity(added.id)
                setNewActivity('')
              })
            }}
          >
            <input value={newActivity} onChange={(e) => setNewActivity(e.target.value)} placeholder="Add your own, e.g. Music time" aria-label="New activity" />
            <button type="submit" className="chip-button" disabled={!newActivity.trim()}>
              Add
            </button>
          </form>
        </section>
      )}

      {p.tab === 'pump' && (
        <section className="card">
          <div className="card-head">
            <h3>
              <span className="round-icon lilac small">
                <PumpIcon />
              </span>
              Pumping
            </h3>
          </div>
          <label className="field">
            <span className="field-label">Amount ({p.unit})</span>
            <input inputMode="decimal" value={pumpAmount} onChange={(e) => setPumpAmount(e.target.value)} placeholder={p.unit === 'oz' ? '4' : '120'} />
          </label>
          <div className="chips">
            {(['left', 'right', 'both'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={pumpSide === s} className={pumpSide === s ? 'chip on' : 'chip'} onClick={() => setPumpSide(pumpSide === s ? null : s)}>
                {s === 'both' ? 'Both' : s === 'left' ? 'Left' : 'Right'}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Minutes (optional)</span>
            <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="20" />
          </label>
          <label className="field">
            <span className="field-label">Optional note</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </section>
      )}

      {p.tab === 'growth' && (
        <section className="card">
          <div className="card-head">
            <h3>
              <span className="round-icon sage small">
                <RulerIcon />
              </span>
              Growth
            </h3>
          </div>
          <MeasureFields text={growth} units={units} onChange={setGrowth} />
          <label className="field">
            <span className="field-label">Optional note</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="At the pediatrician, after a feed…" />
          </label>
        </section>
      )}

      {p.tab === 'vaccine' && (
        <section className="card">
          <div className="card-head">
            <h3>
              <span className="round-icon sage small">
                <PillIcon />
              </span>
              Vaccine given
            </h3>
          </div>
          <div className="chips">
            {p.vaccineTypes.map((t) => (
              <button key={t.id} type="button" aria-pressed={vaccine === t.id} className={vaccine === t.id ? 'chip on' : 'chip'} onClick={() => setVaccine(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="chips" role="group" aria-label="Dose number (optional)">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" aria-pressed={vaccineDose === n} className={vaccineDose === n ? 'chip on' : 'chip'} onClick={() => setVaccineDose(vaccineDose === n ? null : n)}>
                Dose {n}
              </button>
            ))}
          </div>
          <label className="field">
            <span className="field-label">Where (optional)</span>
            <input value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} placeholder="Dr Lee's office" />
          </label>
          <label className="field">
            <span className="field-label">Lot number (optional)</span>
            <input value={lot} maxLength={40} onChange={(e) => setLot(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">Optional note</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Slight fever that evening…" />
          </label>
          <p className="muted small">This is your own record. Ask your pediatrician what is due.</p>
          <form
            className="row-field"
            onSubmit={(e) => {
              e.preventDefault()
              void p.onAddVaccineType(newVaccine).then((added) => {
                if (added) setVaccine(added.id)
                setNewVaccine('')
              })
            }}
          >
            <input value={newVaccine} onChange={(e) => setNewVaccine(e.target.value)} placeholder="Add your own, e.g. Yellow fever" aria-label="New vaccine" />
            <button type="submit" className="chip-button" disabled={!newVaccine.trim()}>
              Add
            </button>
          </form>
        </section>
      )}

      {p.tab === 'note' && (
        <section className="card">
          <label className="field">
            <span className="field-label">Note</span>
            <textarea rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Rash on left cheek, extra fussy after lunch…" autoFocus />
          </label>
        </section>
      )}

      <div className="save-bar">
        <button type="button" className="pill primary wide tall" disabled={!canSave} onClick={save}>
          <CheckIcon width={20} height={20} /> {saveLabel}
        </button>
      </div>
    </div>
  )
}

function TagsCard(props: {
  title: string
  options: string[]
  tags: string[]
  onTags: (t: string[]) => void
  note: string
  onNote: (n: string) => void
  placeholder: string
}) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>{props.title}</h3>
        <span className="muted small">Tap to toggle</span>
      </div>
      <TagChips options={props.options} value={props.tags} onChange={props.onTags} />
      <label className="field">
        <span className="field-label">Optional note</span>
        <textarea rows={2} value={props.note} onChange={(e) => props.onNote(e.target.value)} placeholder={props.placeholder} />
      </label>
    </section>
  )
}

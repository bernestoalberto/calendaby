import { useMemo, useRef, useState } from 'react'
import { addDays, startOfDay } from '../domain/analytics'
import { MIN_PICK_YEAR, pickDay, summaryEnd } from '../domain/dayPick'
import type { BabyEvent } from '../domain/events'
import { formatMinutes, sleepSessions, summarizeDay } from '../domain/summary'
import { Badge, Segmented } from './controls'
import { isTimelineFilter } from '../domain/choices'
import type { UiChoice } from '../domain/choices.model'
import { CHOICE_ICON_COMPONENTS } from './choiceIcons'
import { useChoices } from './choicesContext'
import { BottleIcon, ChevronLeftIcon, ChevronRightIcon, ClockIcon, DiaperIcon, MoonIcon, SunIcon } from './icons'
import { localDay } from './time'
import { buildDayItems, buildDayMap, filterItems, mapTickStyle, visibleFilter } from './timelineItems'
import type { DateNavProps, DayDraft, DayMapCardProps, FilterOption, PickerOpenEvent, StatRowProps, TimelineFilter, TimelineProps } from './timelineItems.model'
import { Thread } from './TimelineThread'

const PICK_DAY_LABEL = 'Pick a day'
/** The earliest day the picker offers, from the earliest year it commits. */
const MIN_PICK_DATE = `${MIN_PICK_YEAR}-01-01`
const FULL_DATE: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }
const TODAY_DATE: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }
const OTHER_DATE: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }
const STAT_ICON = 18
const PILL_ICON = 16
const MAP_ICON = 20
const MIN_SEG_WIDTH = 0.8

/** Opens the native calendar on a tap anywhere on the pill. showPicker() is missing in older WebViews and throws
 *  without a user gesture or in a cross-origin frame; then the input's own tap behaviour still opens it. */
function openPicker(event: PickerOpenEvent) {
  const input = event.currentTarget
  if (typeof input.showPicker !== 'function') return
  try {
    input.showPicker()
  } catch {
    input.focus()
  }
}

/** A stored filter row as a pill: its icon (if any) and label. Rows whose value is not a filter are left out. */
function filterOption(choice: UiChoice): FilterOption[] {
  if (!isTimelineFilter(choice.value)) return []
  const Icon = choice.icon ? CHOICE_ICON_COMPONENTS[choice.icon] : undefined
  const label = Icon ? <><Icon width={PILL_ICON} height={PILL_ICON} /> {choice.label}</> : choice.label
  return [{ value: choice.value, label }]
}

export function Timeline({ events, on, timing, ...ctx }: Readonly<TimelineProps>) {
  const { now, schedule } = ctx
  const today = startOfDay(now)
  // null means "today", so the view follows midnight instead of sticking to the day it was opened on.
  const [picked, setPicked] = useState<number | null>(null)
  const day = picked !== null && picked < today ? picked : today
  const setDay = (next: number) => setPicked(next >= today ? null : next)
  const [filter, setFilter] = useState<TimelineFilter>('all')
  const to = summaryEnd(day, now)
  const pickerRef = useRef<HTMLInputElement>(null)
  // The Today button unmounts once today is shown, so focus moves to the day picker instead of being lost.
  const backToToday = () => {
    setPicked(null)
    pickerRef.current?.focus()
  }

  // The Timeline lists calendar days, so its totals do too, whatever time Today counts its day from.
  const summary = useMemo(() => summarizeDay(events, new Date(to), { ...schedule, countFromMin: undefined }), [events, to, schedule])
  const items = useMemo(() => buildDayItems(events, day, now, timing), [events, day, now, timing])
  const map = useMemo(() => buildDayMap(events, day, now, today), [events, day, now, today])
  const filterOptions = useChoices('timelineFilter', on).flatMap(filterOption)
  const active = visibleFilter(
    filter,
    filterOptions.map((o) => o.value),
  )
  const shown = filterItems(items, active)
  const isToday = day === today

  return (
    <div className="stack" data-weekday={new Date(day).getDay()}>
      <DateNav day={day} today={today} now={now} onDay={setDay} inputRef={pickerRef} />
      {!isToday && (
        <button type="button" className="today-button" onClick={backToToday}>
          Today
        </button>
      )}
      <StatRow summary={summary} />
      <DayMapCard map={map} live={isToday} asleep={isAsleep(events)} />

      <div className="tab-scroll">
        <Segmented variant="pills" value={active} onChange={setFilter} label="Filter" options={filterOptions} />
      </div>

      {shown.length === 0 ? (
        <p className="empty">Nothing logged {isToday ? 'yet today' : 'this day'}. Tap Log or tell Calendaby what happened.</p>
      ) : (
        <Thread items={shown} ctx={ctx} />
      )}
    </div>
  )
}

function isAsleep(events: BabyEvent[]): boolean {
  const last = sleepSessions(events).at(-1)
  return last !== undefined && last.end === undefined
}

function DateNav({ day, today, now, onDay, inputRef }: Readonly<DateNavProps>) {
  const label = day === today ? `Today, ${new Date(day).toLocaleDateString([], TODAY_DATE)}` : new Date(day).toLocaleDateString([], OTHER_DATE)
  // A half-typed value (year 0002, 0202…) stays in the input while the shown day holds; arrows, Today or a
  // committed day change `day`, so the draft no longer matches and the input follows the shown day again.
  const [draft, setDraft] = useState<DayDraft | null>(null)
  const value = draft?.day === day ? draft.text : localDay(day)
  return (
    <div className="date-nav">
      <button type="button" className="icon-button" aria-label="Previous day" onClick={() => onDay(addDays(day, -1))}>
        <ChevronLeftIcon />
      </button>
      <label className="date-pill" data-tour="date-pill">
        <span aria-hidden="true">{label}</span>
        <input
          type="date"
          className="date-pill-input"
          aria-label={`${PICK_DAY_LABEL}, showing ${new Date(day).toLocaleDateString([], FULL_DATE)}`}
          ref={inputRef}
          value={value}
          min={MIN_PICK_DATE}
          max={localDay(today)}
          onClick={openPicker}
          onChange={(e) => {
            const text = e.currentTarget.value
            const chosen = pickDay(text, now)
            // A half-typed value is kept, '' too: Chrome reports '' while a leading 0 waits for its next digit, and
            // restoring the day then would swallow it. A committed (maybe clamped) day shows; blur restores the day.
            setDraft(chosen === null ? { day, text } : null)
            if (chosen !== null) onDay(chosen)
          }}
          onBlur={() => setDraft(null)}
        />
      </label>
      <button type="button" className="icon-button" aria-label="Next day" disabled={day >= today} onClick={() => onDay(addDays(day, 1))}>
        <ChevronRightIcon />
      </button>
    </div>
  )
}

function StatRow({ summary }: Readonly<StatRowProps>) {
  return (
    <div className="stat-row">
      <div>
        <MoonIcon width={STAT_ICON} height={STAT_ICON} />
        <span>
          <small>Sleep</small>
          <b>{formatMinutes(summary.sleepMinutes)}</b>
          <small>Day {formatMinutes(summary.daySleepMinutes)} · Night {formatMinutes(summary.nightSleepMinutes)}</small>
        </span>
      </div>
      <div>
        <SunIcon width={STAT_ICON} height={STAT_ICON} />
        <span>
          <small>Naps</small>
          <b>{summary.naps}</b>
        </span>
      </div>
      <div>
        <DiaperIcon width={STAT_ICON} height={STAT_ICON} />
        <span>
          <small>Diapers</small>
          <b>{summary.changes}</b>
        </span>
      </div>
      <div>
        <BottleIcon width={STAT_ICON} height={STAT_ICON} />
        <span>
          <small>Feeds</small>
          <b>{summary.feeds}</b>
        </span>
      </div>
    </div>
  )
}

function DayMapCard({ map, live, asleep }: Readonly<DayMapCardProps>) {
  const scale = useChoices('mapScale')
  return (
    <section className="card day-map-card">
      <div className="card-head">
        <h3>
          <ClockIcon width={MAP_ICON} height={MAP_ICON} /> 24-Hour Map
        </h3>
        {live && <Badge tone="sage">Live • {asleep ? 'Asleep' : 'Awake'}</Badge>}
      </div>
      <div className="map-scale">
        {scale.map((tick) => (
          <span key={tick.value} style={mapTickStyle(tick.value)}>
            {tick.label}
          </span>
        ))}
      </div>
      <div className="day-map" aria-label="Sleep, feeds and diapers across the day">
        {map.sleeps.map((s) => (
          <span key={s.key} className="seg sleep" style={{ left: `${s.left}%`, width: `${Math.max(MIN_SEG_WIDTH, s.width)}%` }} />
        ))}
        {map.feeds.map((f) => (
          <span key={f.key} className="tick feed" style={{ left: `${f.left}%` }} />
        ))}
        {map.diapers.map((d) => (
          <span key={d.key} className="tick diaper" style={{ left: `${d.left}%` }} />
        ))}
        {map.now !== undefined && <span className="now" style={{ left: `${map.now}%` }} />}
      </div>
      <div className="legend">
        <span className="key sleep">Sleep</span>
        <span className="key feed">Feed</span>
        <span className="key diaper">Diaper</span>
        <span className="key awake">Awake</span>
      </div>
    </section>
  )
}

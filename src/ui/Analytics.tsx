import { useMemo, useState } from 'react'
import { dailyStats, napForecast } from '../domain/analytics'
import type { BabyEvent } from '../domain/events'
import { deduceInsights, feedForecast, sleepForecast } from '../domain/predictions'
import type { Schedule } from '../domain/schedule'
import { formatMinutes } from '../domain/summary'
import { isYearEndReviewSeason } from '../domain/yearReview'
import { useChoices } from './choicesContext'
import { Badge, Segmented } from './controls'
import { BottleIcon, CheckIcon, MoonIcon, ShareIcon, SparkIcon } from './icons'
import { formatAmount, type Unit } from './time'

interface Props {
  events: BabyEvent[]
  now: number
  schedule: Schedule
  unit: Unit
  baby: string
  onShare: (text: string) => void
  onYearReview?: () => void
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

function RhythmCard({
  baby,
  unit,
  forecast,
  feed,
  usualNapMin,
  advice,
}: Readonly<{
  baby: string
  unit: Unit
  forecast: ReturnType<typeof napForecast>
  feed: ReturnType<typeof feedForecast>
  usualNapMin: number | undefined
  advice: string | undefined
}>) {
  if (!forecast && !feed && !usualNapMin) return null
  return (
    <section className="card insight">
      <div className="card-head">
        <h3>
          <SparkIcon width={20} height={20} /> Deduced Rhythm &amp; Advice
        </h3>
        <Badge tone="lilac">Past records</Badge>
      </div>
      {forecast && (
        <p>
          {baby} stays awake about <b>{formatMinutes(forecast.wakeWindowMin)}</b> between sleeps
          {usualNapMin ? <> and naps for about <b>{formatMinutes(usualNapMin)}</b></> : null}.
        </p>
      )}
      {feed && (
        <p>
          Daytime feeds happen every <b>{formatMinutes(feed.intervalMin)}</b>
          {feed.usualBottleMl ? <> (typical bottle: <b>{formatAmount(feed.usualBottleMl, unit)}</b>)</> : null}.
        </p>
      )}
      {advice && <p className="muted">{advice}</p>}
    </section>
  )
}

function SleepRhythmCard({
  range,
  nightAvg,
  dayAvg,
  napsAvg,
  forecast,
  chartDays,
  maxSleep,
}: Readonly<{
  range: '7' | '30'
  nightAvg: number
  dayAvg: number
  napsAvg: number
  forecast: ReturnType<typeof napForecast>
  chartDays: ReturnType<typeof dailyStats>
  maxSleep: number
}>) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>
          <span className="round-icon lilac small">
            <MoonIcon />
          </span>{' '}
          Sleep Rhythm
        </h3>
      </div>
      <div className="kpis">
        <div>
          <small>Night Avg</small>
          <b>{formatMinutes(Math.round(nightAvg))}</b>
        </div>
        <div>
          <small>Day Avg</small>
          <b>{formatMinutes(Math.round(dayAvg))}</b>
          <small>{napsAvg.toFixed(1)} naps/day</small>
        </div>
        <div>
          <small>Wake Window</small>
          <b>{forecast ? formatMinutes(forecast.wakeWindowMin) : '—'}</b>
        </div>
      </div>
      <div className="legend">
        <span className="key sleep">Night</span>
        <span className="key day">Day</span>
      </div>
      <div className="bars" role="img" aria-label="Daily sleep, night and day">
        {chartDays.map((d) => (
          <div key={d.day} className="bar-col">
            <div className="bar" style={{ height: `${((d.nightMin + d.dayMin) / maxSleep) * 100}%` }}>
              <span className="bar-day" style={{ flexGrow: d.dayMin }} />
              <span className="bar-night" style={{ flexGrow: d.nightMin }} />
            </div>
            <span className="bar-label">
              {range === '7' ? new Date(d.day).toLocaleDateString([], { weekday: 'narrow' }) : new Date(d.day).getDate()}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

function IntakeDiapersCard({
  unit,
  bottleAvg,
  nursing,
  bottles,
  wetAvg,
  chartDays,
  maxWet,
}: Readonly<{
  unit: Unit
  bottleAvg: number
  nursing: number
  bottles: number
  wetAvg: number
  chartDays: ReturnType<typeof dailyStats>
  maxWet: number
}>) {
  const x = (i: number) => 10 + (chartDays.length > 1 ? (i * 280) / (chartDays.length - 1) : 140)
  const y = (wet: number) => 60 - (wet / maxWet) * 50

  return (
    <section className="card">
      <div className="card-head">
        <h3>
          <span className="round-icon sage small">
            <BottleIcon />
          </span>{' '}
          Intake &amp; Diapers
        </h3>
        {bottleAvg > 0 && <Badge tone="sage">{formatAmount(bottleAvg, unit)} / day</Badge>}
      </div>
      <div className="composition">
        <div className="comp-head">
          <span>Feed composition</span>
          <b>
            {nursing} nursing + {bottles} bottles
          </b>
        </div>
        <div className="comp-bar">
          <span className="nursing" style={{ flexGrow: nursing || 0.0001 }} />
          <span className="bottle" style={{ flexGrow: bottles || 0.0001 }} />
        </div>
      </div>
      <div className="comp-head">
        <span>Wet diapers per day</span>
        <b className="sage-text">{wetAvg.toFixed(1)} / day</b>
      </div>
      <svg className="line" viewBox="0 0 300 70" role="img" aria-label="Wet diapers per day">
        <polyline points={chartDays.map((d, i) => `${x(i)},${y(d.wet)}`).join(' ')} fill="none" />
        {chartDays.map((d, i) => (
          <circle key={d.day} cx={x(i)} cy={y(d.wet)} r="4" />
        ))}
      </svg>
      <div className="line-labels">
        {chartDays.map((d) => (
          <span key={d.day}>{d.wet}</span>
        ))}
      </div>
    </section>
  )
}

export function Analytics({ events, now, schedule, unit, baby, onShare, onYearReview }: Readonly<Props>) {
  const [range, setRange] = useState<'7' | '30'>('7')
  const rangeOptions = useChoices('analyticsRange').map((c) => ({ value: c.value as '7' | '30', label: c.label }))
  const days = useMemo(() => dailyStats(events, Number(range), now, schedule), [events, range, now, schedule])
  const forecast = useMemo(() => napForecast(events, now, schedule), [events, now, schedule])
  const sleep = useMemo(() => sleepForecast(events, now, schedule), [events, now, schedule])
  const feed = useMemo(() => feedForecast(events, now), [events, now])
  const insights = useMemo(() => deduceInsights(events, baby, now, schedule), [events, baby, now, schedule])
  const logged = days.filter((d) => d.nightMin + d.dayMin + d.feeds + d.wet + d.dirty > 0)
  const nightAvg = avg(logged.map((d) => d.nightMin))
  const dayAvg = avg(logged.map((d) => d.dayMin))
  const napsAvg = avg(logged.map((d) => d.naps))
  const bottleAvg = avg(logged.map((d) => d.bottleMl))
  const wetAvg = avg(logged.map((d) => d.wet))
  const nursing = days.reduce((a, d) => a + d.nursing, 0)
  const bottles = days.reduce((a, d) => a + d.bottles, 0)
  const maxSleep = Math.max(60, ...days.map((d) => d.nightMin + d.dayMin))
  const maxWet = Math.max(1, ...days.map((d) => d.wet))
  const chartDays = range === '7' ? days : days.filter((_, i) => i % 3 === (days.length - 1) % 3)

  function summaryText(): string {
    const bottleNote = bottleAvg ? `, ${formatAmount(bottleAvg, unit)} bottle a day` : ''
    return [
      `${baby}: ${range}-day summary from Calendaby`,
      `Sleep: ${formatMinutes(Math.round(nightAvg))} at night, ${formatMinutes(Math.round(dayAvg))} in the day, ${napsAvg.toFixed(1)} naps a day`,
      forecast ? `Average wake window: ${formatMinutes(forecast.wakeWindowMin)}` : '',
      `Feeds: ${nursing} nursing, ${bottles} bottles${bottleNote}`,
      `Wet diapers: ${wetAvg.toFixed(1)} a day`,
    ]
      .filter(Boolean)
      .join('\n')
  }

  if (logged.length === 0) {
    return (
      <div className="stack">
        <h2 className="page-title">Trends</h2>
        <p className="empty">Trends appear after a day or two of logging.</p>
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h2 className="page-title">Trends</h2>
          <p className="muted">{baby} • {logged.length} days logged</p>
        </div>
        {onYearReview && isYearEndReviewSeason(now) && (
          <button type="button" className="chip-button" onClick={onYearReview}>
            {new Date(now).getFullYear()} Year in Review
          </button>
        )}
      </div>

      <Segmented
        label="Trends range"
        value={range}
        onChange={setRange}
        options={rangeOptions}
      />

      <RhythmCard
        baby={baby}
        unit={unit}
        forecast={forecast}
        feed={feed}
        usualNapMin={sleep.usualNapMin}
        advice={insights[0]?.advice}
      />

      <SleepRhythmCard
        range={range}
        nightAvg={nightAvg}
        dayAvg={dayAvg}
        napsAvg={napsAvg}
        forecast={forecast}
        chartDays={chartDays}
        maxSleep={maxSleep}
      />

      <IntakeDiapersCard
        unit={unit}
        bottleAvg={bottleAvg}
        nursing={nursing}
        bottles={bottles}
        wetAvg={wetAvg}
        chartDays={chartDays}
        maxWet={maxWet}
      />

      <section className="card share">
        <span className="round-icon lilac big">
          <CheckIcon />
        </span>
        <h3>Pediatrician-ready summary</h3>
        <p className="muted">Sleep, feeds and diapers for the last {range} days, as text you can send to your pediatrician or partner.</p>
        <button type="button" className="pill primary wide tall" onClick={() => onShare(summaryText())}>
          <ShareIcon width={20} height={20} /> Share Summary
        </button>
      </section>

      <p className="cheer">You're doing a great job tracking {baby}'s rhythm.</p>
    </div>
  )
}

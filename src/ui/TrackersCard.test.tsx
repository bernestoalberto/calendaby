import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { TEMPERATURE_TRACKER_ID } from '../domain/temperature'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackersCardProps } from './today.model'
import { TrackersCard } from './TrackersCard'

const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const MINUTE_MS = 60_000
const DAY_MS = 86_400_000
const UNIT = '°F'
const NORMAL_BADGE = 'data-temp-band="normal">Normal</span>'
const LOG_READING = '+ Log reading</button>'
const noop = () => undefined

const tracker = (patch: object) =>
  ({ id: TEMPERATURE_TRACKER_ID, label: 'Temperature', icon: 'spark', color: 'sage', state: 'active', pinned: true, measure: 'number', unit: UNIT, quick: [98.6, 100.4], goal: null, ...patch }) as unknown as TrackerDef
const reading = (value: number, at: number) =>
  ({ id: `t${at}`, kind: 'track', trackerId: TEMPERATURE_TRACKER_ID, label: 'Temperature', measure: 'number', value, unit: UNIT, at, loggedBy: 'Mum' }) as BabyEvent
const TUMMY = tracker({ id: 'tummy', label: 'Tummy time', measure: 'minutes', unit: '', quick: [5] })

const card = (patch: Partial<TrackersCardProps> = {}) =>
  renderToStaticMarkup(
    <TrackersCard now={NOW} schedule={DEFAULT_SCHEDULE} trackers={[tracker({})]} events={[]} onQuickLog={noop} onLogReading={noop} onStartTrackerTimer={noop} onStopTrackerTimer={noop} onOpenActivity={noop} {...patch} />,
  )

describe('the temperature row on Pinned trackers', () => {
  it('shows the latest reading today with its badge and no second tone', () => {
    const html = card({ events: [reading(101, NOW - 2 * MINUTE_MS), reading(98.6, NOW - MINUTE_MS)] })
    expect(html).toContain('98.6 °F')
    expect(html).toContain(NORMAL_BADGE)
    expect(html).not.toContain('metric-')
  })

  it('says None today, without a badge, when the last reading was on another day', () => {
    const html = card({ events: [reading(98.6, NOW - DAY_MS)] })
    expect(html).toContain('None today')
    expect(html).not.toContain('data-temp-band')
  })

  it('has one full-height Log reading button in place of the quick picks and timer', () => {
    const html = card()
    expect(html.split(LOG_READING)).toHaveLength(2)
    expect(html).toMatch(/<button[^>]*class="pill [^>]*>\+ Log reading/)
    expect(html).not.toContain('class="chip"')
    expect(html).toContain('All trackers')
  })

  it('still renders with no way to log', () => {
    const html = card({ onQuickLog: undefined, onLogReading: undefined })
    expect(html).toContain('None today')
    expect(html).not.toContain(LOG_READING)
  })

  it('leaves other trackers their timer and quick picks', () => {
    const html = card({ trackers: [TUMMY] })
    expect(html).toContain('>Start</button>')
    expect(html).toContain('aria-label="Log Tummy time 5m"')
    expect(html).not.toContain(LOG_READING)
  })
})

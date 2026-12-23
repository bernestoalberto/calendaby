import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { DEFAULT_TEMPERATURE_LIMITS } from '../domain/temperature'
import type { TrackerDef } from '../domain/trackerStore.model'
import { Activity } from './Activity'
import { LogCards, type LogCardProps } from './LogCards'
import { emptyForm } from './logDrafts'
import { TemperatureBadge } from './TemperatureBadge'
import { TemperatureLimitsContext } from './temperatureLimitsContext'
import { Timeline } from './Timeline'

const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const MINUTE_MS = 60_000
const GOAL_MIN = 20
const UNIT = '°F'
const FEVER_BADGE = 'data-temp-band="fever">Fever</span>'
const noop = () => undefined

const tracker = (id: string) =>
  ({ id, label: 'Temperature', icon: 'spark', color: 'sage', state: 'active', measure: 'number', unit: UNIT, quick: [98.6, 100.4], goal: null }) as unknown as TrackerDef
const reading = (trackerId: string) =>
  ({ id: 't1', kind: 'track', trackerId, label: 'Temperature', measure: 'number', value: 101, unit: UNIT, at: NOW - MINUTE_MS, loggedBy: 'Mum' }) as BabyEvent

const activity = (id: string, events: BabyEvent[]) =>
  renderToStaticMarkup(
    <Activity baby="Sam" events={events} now={NOW} types={[]} trackers={[tracker(id)]} quickMinutes={[]} goalMin={GOAL_MIN} onGoal={noop} onLog={noop} onEdit={noop} />,
  )
const timeline = (id: string) =>
  renderToStaticMarkup(
    <Timeline events={[reading(id)]} now={NOW} schedule={DEFAULT_SCHEDULE} unit="ml" baby="Sam" activityTypes={[]} on={() => false} issues={[]} onDelete={noop} onEdit={noop} />,
  )
const log = (id: string, trackValue: string) => {
  const props = {
    tab: 'activity',
    now: NOW,
    lists: { durations: [] },
    form: { ...emptyForm('', id), trackValue },
    set: noop,
    activityTypes: [],
    trackers: [tracker(id)],
    logTimers: {},
  } as unknown as LogCardProps
  return renderToStaticMarkup(<LogCards {...props} />)
}

describe('TemperatureBadge', () => {
  it.each([
    [96.9, 'low', 'Low'],
    [98.6, 'normal', 'Normal'],
    [99.5, 'warm', 'Close to fever'],
    [100.4, 'fever', 'Fever'],
  ])('shows %s °F with the %s colour and the word %s', (value, band, word) => {
    expect(renderToStaticMarkup(<TemperatureBadge trackerId="temperature" value={value} unit={UNIT} />)).toContain(`data-temp-band="${band}">${word}</span>`)
  })

  it('shows nothing for any other tracker', () => {
    expect(renderToStaticMarkup(<TemperatureBadge trackerId="bath" value={101} unit={UNIT} />)).toBe('')
  })

  it('follows the limits the app provides', () => {
    const html = renderToStaticMarkup(
      <TemperatureLimitsContext value={{ ...DEFAULT_TEMPERATURE_LIMITS, warmF: 98 }}>
        <TemperatureBadge trackerId="temperature" value={98.6} unit={UNIT} />
      </TemperatureLimitsContext>,
    )
    expect(html).toContain('Close to fever')
  })
})

describe('where the badge shows', () => {
  it('marks a reading in the Timeline and the Activity recent list', () => {
    expect(timeline('temperature')).toContain(FEVER_BADGE)
    expect(activity('temperature', [reading('temperature')])).toContain(FEVER_BADGE)
  })

  it('shows beside a typed value in Log, and not while the box is empty', () => {
    expect(log('temperature', '101')).toContain(FEVER_BADGE)
    expect(log('temperature', ' ')).not.toContain(FEVER_BADGE)
    expect(log('temperature', '')).not.toContain('class="badge')
  })

  it.each(['1', '10', '29.9', 'abc'])('shows no badge for %s, which is not a plausible reading', (typed) => {
    expect(log('temperature', typed)).not.toContain('class="badge')
  })

  it('keeps the badge in one group with the value field', () => {
    expect(log('temperature', '101')).toMatch(/<div class="field-with-badge">.*<input[^>]*value="101".*Fever<\/span><\/div>/)
  })

  it('tints the quick picks and says the band in their names', () => {
    for (const html of [activity('temperature', []), log('temperature', '')]) {
      expect(html).toMatch(/<button[^>]*aria-label="[^"]*98\.6 °F, Normal"[^>]*data-temp-band="normal"/)
      expect(html).toMatch(/<button[^>]*aria-label="[^"]*100\.4 °F, Fever"[^>]*data-temp-band="fever"/)
    }
  })

  it('lays out quick picks with a unit so a value and its unit stay on one line', () => {
    expect(log('temperature', '')).toContain('class="presets with-unit"')
  })

  it('leaves every other number tracker plain', () => {
    for (const html of [timeline('bath'), activity('bath', [reading('bath')]), log('bath', '101')]) expect(html).not.toContain('data-temp-band')
  })
})
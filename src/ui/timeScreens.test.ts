import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { EMPTY_TIMER } from '../domain/nursing'
import { DEFAULT_LISTS } from '../domain/options'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import { EditSheet } from './EditSheet'
import { Logger, type LogTab } from './Logger'
import { SleepWhen } from './SleepWhen'

// Drawn on the server renderer, so each kind's fields are checked without a browser. Taps are covered by e2e/when.spec.ts.
const NOW = new Date(2026, 10, 20, 18, 40).getTime()
const nothing = () => {}
const none = async () => undefined

const logger: ComponentProps<typeof Logger> = {
  baby: 'Ada',
  now: NOW,
  unit: 'oz',
  activityTypes: [{ id: 'tummy', label: 'Tummy time' }],
  vaccineTypes: [{ id: 'mmr', label: 'MMR' }],
  lists: DEFAULT_LISTS,
  on: () => true,
  onAddActivityType: none,
  onAddVaccineType: none,
  tab: 'feed',
  onTab: nothing,
  logTimers: {},
  onStartCourse: nothing,
  onLogTimer: nothing,
  onUnit: nothing,
  asleep: false,
  timer: EMPTY_TIMER,
  onTimer: nothing,
  onSave: nothing,
  onToggleSleep: nothing,
  limitH: 13,
  limits: DEFAULT_TIMING_CONFIG,
}
const log = (over: Partial<ComponentProps<typeof Logger>>) => renderToStaticMarkup(createElement(Logger, { ...logger, ...over }))

const event = (e: Record<string, unknown>) => ({ id: 'a', at: NOW - 3_600_000, loggedBy: 'dad', ...e }) as BabyEvent
const edit = (...events: BabyEvent[]) =>
  renderToStaticMarkup(createElement(EditSheet, { events, now: NOW, unit: 'ml', types: logger.activityTypes, limitH: 13, onSave: none, onClose: nothing }))

describe('the Log screen', () => {
  const marks: Record<LogTab, string> = {
    feed: 'Bottle Feed',
    breast: 'Nursing Stopwatch',
    sleep: 'Add a past sleep',
    diaper: 'Diaper Change',
    med: 'Dose in ml',
    note: 'Rash on left cheek',
    activity: 'Tummy time',
    pump: 'Pumping',
    growth: 'Weight (lb)',
    vaccine: 'Vaccine given',
    solids: 'What did they try',
  }

  it('shows the fields of each tab, with Save off until there is something to save', () => {
    for (const [tab, mark] of Object.entries(marks) as [LogTab, string][]) {
      expect(log({ tab }), tab).toContain(mark)
    }
    expect(log({ tab: 'diaper' })).toMatch(/disabled=""[^>]*>.*Save Diaper/)
  })

  it('puts the main card first and the time card under it, without "min ago" chips or a reset while untouched', () => {
    for (const [tab, mark] of Object.entries(marks) as [LogTab, string][]) {
      if (tab === 'sleep') continue
      const html = log({ tab })
      const time = html.search(/>(Time|Started)<\/label>/)
      expect(time, tab).toBeGreaterThan(html.indexOf(mark))
      expect(time, tab).toBeLessThan(html.indexOf('save-bar'))
      expect(html, tab).not.toContain('how long ago')
      expect(html, tab).not.toContain('min ago')
      expect(html, tab).not.toContain('>Now</button>')
      expect(html, tab).toContain('Another day for')
    }
  })

  it('labels the nursing time Started', () => {
    expect(log({ tab: 'breast' })).toContain('>Started</label>')
  })

  it('keeps the "min ago" chips on the past sleep wake-up', () => {
    expect(log({ tab: 'sleep' })).toContain('how long ago')
  })

  it('puts the bottle amount chips above the stepper', () => {
    const html = log({ tab: 'feed' })
    expect(html.indexOf('class="presets"')).toBeGreaterThan(0)
    expect(html.indexOf('class="presets"')).toBeLessThan(html.indexOf('class="stepper"'))
  })

  it('says how long the baby has been asleep or up', () => {
    expect(log({ asleep: true, current: { start: NOW - 3_600_000 }, tab: 'sleep' })).toContain('Asleep 1h 0m')
    expect(log({ awakeSince: NOW - 600_000, tab: 'sleep' })).toContain('Up since')
  })

  it('hides a tab whose feature is off', () => {
    expect(log({ on: (f) => f !== 'pumping' })).not.toContain('>Pump<')
  })
})

describe('the edit sheet', () => {
  it('shows the fields of each kind', () => {
    expect(edit(event({ kind: 'feed', method: 'bottle' }))).toContain('Milk')
    expect(edit(event({ kind: 'feed', method: 'breast' }))).toContain('Left minutes')
    expect(edit(event({ kind: 'diaper', contents: 'wet' }))).toContain('Contents')
    expect(edit(event({ kind: 'med', name: 'tylenol' }))).toContain('Dose (ml)')
    expect(edit(event({ kind: 'activity', type: 'gone' }))).toContain('value="gone"')
    expect(edit(event({ kind: 'pump' }))).toContain('Amount (ml)')
    expect(edit(event({ kind: 'vaccine', vaccineId: 'mmr', label: 'MMR' }))).toContain('Lot number')
    expect(edit(event({ kind: 'measure', weightG: 6000 }))).toContain('Weight (kg)')
  })

  it('asks for both times of a sleep', () => {
    const html = edit(event({ kind: 'sleep', phase: 'start' }), event({ id: 'b', at: NOW, kind: 'sleep', phase: 'end' }))
    expect(html).toContain('Edit sleep')
    expect(html).toContain('Fell asleep')
    expect(html).toContain('Woke up')
  })
})

describe('the sleep prompt', () => {
  it('leaves out the choices from before the sleep began', () => {
    const html = renderToStaticMarkup(
      createElement(SleepWhen, { phase: 'end', baby: 'Ada', now: NOW, startedAt: NOW - 12 * 60_000, agoChoices: [5, 30], limitH: 13, onPick: nothing, onClose: nothing }),
    )
    expect(html).toContain('5m ago')
    expect(html).not.toContain('30m ago')
    expect(html).toContain('Save woke up at')
  })
})

describe('the sleep sheet', () => {
  it('asks the question with the plain verb', () => {
    const ask = (phase: 'start' | 'end') =>
      renderToStaticMarkup(createElement(SleepWhen, { phase, baby: 'Ada', now: NOW, agoChoices: [], limitH: 13, onPick: nothing, onClose: nothing })).replaceAll('<!-- -->', '')
    expect(ask('end')).toContain('When did Ada wake up?')
    expect(ask('start')).toContain('When did Ada fall asleep?')
    expect(ask('end')).not.toContain('When did Ada woke up')
  })
})

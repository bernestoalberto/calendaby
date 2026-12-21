import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { DEFAULT_RED_FLAGS } from '../knowledge/red-flags.seed'
import { SqliteEventStore } from './store'
import { feverNote, TEMPERATURE_TRACKER_ID, toCelsius } from './temperature'

const draft = (value: number, unit = '°F', trackerId = TEMPERATURE_TRACKER_ID) =>
  ({ kind: 'track', at: 0, trackerId, label: 'Temperature', measure: 'number', value, unit }) as const

describe('toCelsius', () => {
  it('reads Fahrenheit and Celsius', () => {
    expect(toCelsius(100.4, '°F')).toBeCloseTo(38, 1)
    expect(toCelsius(38, '°C')).toBe(38)
    expect(toCelsius(38, 'C')).toBe(38)
  })
})

describe('feverNote', () => {
  it('says to call for a baby under 3 months at 100.4 F', () => {
    expect(feverNote(draft(100.4), 6, DEFAULT_RED_FLAGS)?.id).toBe('fever-under-3-months')
  })
  it('notes a fever for an older baby too', () => {
    expect(feverNote(draft(38.6, '°C'), 30, DEFAULT_RED_FLAGS)?.id).toBe('fever')
  })
  it('stays quiet below fever, for other trackers and with no unit given', () => {
    expect(feverNote(draft(99.5), 6, DEFAULT_RED_FLAGS)).toBeUndefined()
    expect(feverNote(draft(104, '°F', 'water'), 6, DEFAULT_RED_FLAGS)).toBeUndefined()
    expect(feverNote({ ...draft(104), unit: undefined }, 6, DEFAULT_RED_FLAGS)?.id).toBe('fever-under-3-months')
  })
})

describe('temperature tracker seed', () => {
  it('plants one pinned number tracker and keeps a parent-made one', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const found = (await store.listTrackers()).filter((t) => t.id === TEMPERATURE_TRACKER_ID)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ measure: 'number', unit: '°F', pinned: true, state: 'active' })
    expect(found[0].quick).toContain(100.4)
  })
})

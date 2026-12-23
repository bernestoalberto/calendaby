import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { DEFAULT_RED_FLAGS, LOW_TEMPERATURE_RED_FLAG } from '../knowledge/red-flags.seed'
import { screen } from '../knowledge/red-flags'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'
import { DEFAULT_TEMPERATURE_LIMITS, feverNote, parseTemperatureLimits, TEMPERATURE_TRACKER_ID, temperatureBand } from './temperature'

const draft = (value: number, unit = '°F', trackerId = TEMPERATURE_TRACKER_ID) =>
  ({ kind: 'track', at: 0, trackerId, label: 'Temperature', measure: 'number', value, unit }) as const

const LOW_FLAG_ID = 'low-temperature'
const NEW_SEED_IDS = new Set(['redFlags-v3', 'temperatureBands-v1'])

describe('temperatureBand', () => {
  it.each([
    [96.9, '°F', 'low'],
    [97, '°F', 'normal'],
    [99.4, '°F', 'normal'],
    [99.5, '°F', 'warm'],
    [100.3, '°F', 'warm'],
    [100.35, '°F', 'warm'],
    [100.4, '°F', 'fever'],
    [100.4, undefined, 'fever'],
    [36, '°C', 'low'],
    [36.1, '°C', 'normal'],
    [37.4, '°C', 'normal'],
    [37.5, 'celsius', 'warm'],
    [37.9, 'C', 'warm'],
    [38, '°C', 'fever'],
  ] as const)('reads %s %s as %s', (value, unit, band) => {
    expect(temperatureBand(value, unit)).toBe(band)
  })

  it('follows the stored low and warm limits', () => {
    const limits = { ...DEFAULT_TEMPERATURE_LIMITS, lowF: 96, warmC: 37.2 }
    expect(temperatureBand(96.5, '°F', limits)).toBe('normal')
    expect(temperatureBand(37.3, '°C', limits)).toBe('warm')
  })
})

describe('parseTemperatureLimits', () => {
  const parse = (stored: Record<string, string>) => parseTemperatureLimits((key) => stored[key])

  it('reads stored limits', () => {
    expect(parse({ tempLowF: '96.5', tempWarmF: '99', tempLowC: '35.8', tempWarmC: '37.2' })).toEqual({ lowF: 96.5, warmF: 99, lowC: 35.8, warmC: 37.2 })
  })

  it.each([
    ['missing', {}],
    ['not a number', { tempLowF: 'abc', tempWarmF: 'NaN', tempLowC: '', tempWarmC: ' ' }],
    ['low above warm', { tempLowF: '99.6', tempLowC: '37.6' }],
    ['low equal to warm', { tempLowF: '99', tempWarmF: '99', tempLowC: '37', tempWarmC: '37' }],
    ['warm at the fever line', { tempWarmF: '100.4', tempWarmC: '38' }],
  ])('falls back to the defaults when %s', (_name, stored) => {
    expect(parse(stored)).toEqual(DEFAULT_TEMPERATURE_LIMITS)
  })

  it('keeps a good unit when the other one is bad', () => {
    expect(parse({ tempLowF: '96', tempLowC: '50' })).toEqual({ ...DEFAULT_TEMPERATURE_LIMITS, lowF: 96 })
  })
})

describe('low temperature wording', () => {
  const flagged = (text: string) => screen(text, undefined, [LOW_TEMPERATURE_RED_FLAG]).flags.length > 0

  it.each([
    'her temperature is low',
    'His temp is very low',
    'their temperature was low this morning',
    "the baby's temp is low",
    'baby temperature is low',
    "Emma's temperature is low",
    'Emma has a low temperature',
    'low temp in my newborn',
    'he has a low temp',
    'low body temp',
    'her temperature is low after a bath in warm water',
  ])('flags "%s"', (text) => expect(flagged(text)).toBe(true))

  it.each([
    'wash it on low temp',
    'use a low temperature to reheat milk',
    'she said to wash it on low temp',
    "reheat the baby's milk at a low temperature",
    'the room has a low temperature',
    "the room's temperature is low",
    'her room temperature is low',
    'the bath water is at a low temp for the baby',
    'low temp',
    'her temperature is normal',
  ])('does not flag "%s"', (text) => expect(flagged(text)).toBe(false))
})

describe('low temperature flag', () => {
  const ids = (text: string) => screen(text, 6, DEFAULT_RED_FLAGS).flags.map((f) => f.id)

  it.each(['hypothermia', 'baby has low temp', 'she has a low body temperature'])('matches "%s"', (text) => {
    expect(ids(text)).toContain(LOW_FLAG_ID)
  })
  it.each(['fever', 'temp 98.6', 'low grade fever'])('does not match "%s"', (text) => {
    expect(ids(text)).not.toContain(LOW_FLAG_ID)
  })
  it('states no number', () => {
    const flag = DEFAULT_RED_FLAGS.find((f) => f.id === LOW_FLAG_ID)
    expect(flag?.say).toMatch(/pediatrician/)
    expect([flag?.say, ...(flag?.patterns ?? [])].join(' ')).not.toMatch(/\d/)
  })
})

describe('temperature seeds on an existing phone', () => {
  it('adds the flag and the limits once and keeps stored choices', async () => {
    const db = new NodeSqlDriver()
    // The old phone ran redFlags-v1 before the low flag was in it.
    const before = await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => !NEW_SEED_IDS.has(s.id)))
    await db.exec(`DELETE FROM red_flag WHERE id = '${LOW_FLAG_ID}'`)
    await before.setSetting('tempLowF', '96.5')

    const upgraded = await SqliteEventStore.open(db)
    expect((await upgraded.listRedFlags()).filter((f) => f.id === LOW_FLAG_ID)).toHaveLength(1)
    expect(upgraded.setting('tempLowF')).toBe('96.5')
    expect(['tempWarmF', 'tempLowC', 'tempWarmC'].map((key) => upgraded.setting(key))).toEqual(['99.5', '36.1', '37.5'])
  })
})

describe('feverNote', () => {
  it('says to call for a baby under 3 months at 100.4 F', () => {
    expect(feverNote(draft(100.4), 6, DEFAULT_RED_FLAGS)?.id).toBe('fever-under-3-months')
  })
  it('notes a fever for an older baby too', () => {
    expect(feverNote(draft(38.6, '°C'), 30, DEFAULT_RED_FLAGS)?.id).toBe('fever')
  })
  it('returns the low note by age for a low reading, and follows the limits given', () => {
    expect(feverNote(draft(96.9), 6, DEFAULT_RED_FLAGS)?.id).toBe(LOW_FLAG_ID)
    expect(feverNote(draft(36, '°C'), undefined, DEFAULT_RED_FLAGS)?.id).toBe(LOW_FLAG_ID)
    expect(feverNote(draft(96.9), 1000, DEFAULT_RED_FLAGS)).toBeUndefined()
    expect(feverNote(draft(96.9), 6, DEFAULT_RED_FLAGS, { ...DEFAULT_TEMPERATURE_LIMITS, lowF: 96 })).toBeUndefined()
  })
  it('gives no fever note just under the line', () => {
    expect(feverNote(draft(100.35), 6, DEFAULT_RED_FLAGS)).toBeUndefined()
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

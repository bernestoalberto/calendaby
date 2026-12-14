import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_TRACKER_SCHEDULE_CONFIG, TRACKER_SCHEDULE_SETTING_KEYS, TRACKER_SCHEDULE_SKIPPED_KEY } from '../domain/trackerSchedule'
import type { TrackerDef } from '../domain/trackerStore.model'
import { buildTrackerScheduleView, createSkipQueue, configFromSettingKey, readSkipped, scheduleSettingKey, skipOccurrence } from './trackerScheduleView'
import type { SettingsPort } from './trackerScheduleView.model'

const CONFIG = DEFAULT_TRACKER_SCHEDULE_CONFIG
const local = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime()
const NOW = local(2026, 6, 10, 9)
const SINCE = local(2026, 1, 1)

const tracker = (id: string, schedule: string, state: TrackerDef['state'] = 'active'): TrackerDef => ({
  id, label: id, measure: 'done', unit: '', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state, pinned: false, sort: 0, schedule,
})

const entry = (id: string, at: number): BabyEvent => ({
  id, at, loggedBy: 'Dad', kind: 'track', trackerId: 'vit', label: 'Vit', measure: 'done', value: 1,
})

const memoryPort = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial))
  const port: SettingsPort = {
    read: (key) => data.get(key),
    write: async (key, value) => {
      data.set(key, value)
    },
  }
  return { port, data }
}

const VIT = tracker('vit', `d;on;${SINCE};0800`)

describe('buildTrackerScheduleView', () => {
  it('classifies the active child times over the lookback window', () => {
    const view = buildTrackerScheduleView({ trackers: [VIT], events: [entry('e', local(2026, 6, 10, 8))], childId: 'default', now: NOW, config: CONFIG, skipped: ['vit:default:2026-06-09-0800'] })
    expect(view.map((o) => `${o.key}=${o.status}`)).toEqual([
      'vit:default:2026-06-07-0800=missed',
      'vit:default:2026-06-08-0800=missed',
      'vit:default:2026-06-09-0800=skipped',
      'vit:default:2026-06-10-0800=done',
    ])
  })

  it('returns nothing for trackers without a usable schedule', () => {
    const trackers = [tracker('none', ''), tracker('off', 'd;off;0;0800'), tracker('hidden', `d;on;${SINCE};0800`, 'hidden')]
    expect(buildTrackerScheduleView({ trackers, events: [], childId: 'default', now: NOW, config: CONFIG, skipped: [] })).toEqual([])
  })

  it('with lookbackDays 0 shows today only', () => {
    const view = buildTrackerScheduleView({ trackers: [VIT], events: [], childId: 'default', now: NOW, config: { ...CONFIG, lookbackDays: 0 }, skipped: [] })
    expect(view.map((o) => o.key)).toEqual(['vit:default:2026-06-10-0800'])
  })
})

describe('readSkipped', () => {
  it('reads corrupt or missing storage as empty', () => {
    expect(readSkipped(memoryPort().port.read, CONFIG)).toEqual([])
    expect(readSkipped(memoryPort({ [TRACKER_SCHEDULE_SKIPPED_KEY]: '{oops' }).port.read, CONFIG)).toEqual([])
  })
})

describe('skipOccurrence', () => {
  it('reads the stored ledger fresh, adds the key and writes it back', async () => {
    const { port, data } = memoryPort({ [TRACKER_SCHEDULE_SKIPPED_KEY]: '["old"]' })
    await expect(skipOccurrence(port, 'k')).resolves.toEqual(['old', 'k'])
    expect(data.get(TRACKER_SCHEDULE_SKIPPED_KEY)).toBe('["old","k"]')
  })

  it('trims to the ledger size stored now, not one captured earlier', async () => {
    const full = JSON.stringify(Array.from({ length: 20 }, (_, i) => `k${i}`))
    const { port } = memoryPort({ [TRACKER_SCHEDULE_SKIPPED_KEY]: full, [TRACKER_SCHEDULE_SETTING_KEYS.skippedLedgerSize]: '20' })
    const next = await skipOccurrence(port, 'new')
    expect(next).toHaveLength(20)
    expect(next.at(-1)).toBe('new')
    expect(next).not.toContain('k0')
  })

  it('rejects when the write fails', async () => {
    const port: SettingsPort = { read: () => undefined, write: () => Promise.reject(new Error('disk full')) }
    await expect(skipOccurrence(port, 'k')).rejects.toThrow('disk full')
  })
})

describe('createSkipQueue', () => {
  it('stores concurrent skips in call order', async () => {
    const { port, data } = memoryPort()
    const skip = createSkipQueue(port)
    const [first, second] = await Promise.all([skip('a'), skip('b')])
    expect(first).toEqual(['a'])
    expect(second).toEqual(['a', 'b'])
    expect(data.get(TRACKER_SCHEDULE_SKIPPED_KEY)).toBe('["a","b"]')
  })

  it('is not blocked by a failed write', async () => {
    const { port: inner, data } = memoryPort()
    let failNext = true
    const port: SettingsPort = {
      read: inner.read,
      write: (key, value) => {
        if (failNext) {
          failNext = false
          return Promise.reject(new Error('busy'))
        }
        return inner.write(key, value)
      },
    }
    const skip = createSkipQueue(port)
    const failed = skip('a')
    const next = skip('b')
    await expect(failed).rejects.toThrow('busy')
    await expect(next).resolves.toEqual(['b'])
    await expect(skip('c')).resolves.toEqual(['b', 'c'])
    expect(data.get(TRACKER_SCHEDULE_SKIPPED_KEY)).toBe('["b","c"]')
  })
})

describe('scheduleSettingKey and configFromSettingKey', () => {
  it('turns the stored config strings into a memo key and back into the config', () => {
    const { port, data } = memoryPort({ [TRACKER_SCHEDULE_SETTING_KEYS.graceMin]: '30', [TRACKER_SCHEDULE_SETTING_KEYS.lookbackDays]: '2' })
    const key = scheduleSettingKey(port.read)
    expect(configFromSettingKey(key)).toEqual({ ...CONFIG, graceMin: 30, lookbackDays: 2 })
    data.set(TRACKER_SCHEDULE_SETTING_KEYS.graceMin, '45')
    expect(scheduleSettingKey(port.read)).not.toBe(key)
  })

  it('gives the defaults for nothing stored or an unreadable key', () => {
    expect(configFromSettingKey(scheduleSettingKey(memoryPort().port.read))).toEqual(CONFIG)
    expect(configFromSettingKey('{}')).toEqual(CONFIG)
  })
})
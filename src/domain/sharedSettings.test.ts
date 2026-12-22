import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DAY_START,
  DEFAULT_NIGHT_START,
  isSharedKey,
  LEGACY_SHARED_KEYS,
  SettingChange,
  SHARED_KEYS,
  SharedSetting,
} from './sharedSettings'

describe('sharedSettings', () => {
  it('exports the legacy keys, all 8 shared keys, and schedule defaults', () => {
    expect(LEGACY_SHARED_KEYS).toEqual(['baby', 'birth', 'tummyGoal', 'babySex'])
    expect(SHARED_KEYS).toEqual([
      'baby', 'birth', 'tummyGoal', 'babySex', 'dayStart', 'nightStart', 'wakeWindows', 'napLength',
      'unit', 'sleepGoalHours', 'sleepGoalAuto', 'timeZone',
      'list.amountsOz', 'list.amountsMl', 'list.durations', 'list.activityMinutes', 'list.sleepAgo', 'list.meds', 'list.feedTags', 'list.diaperTags',
    ])
    expect(SHARED_KEYS).toHaveLength(20)
    expect(DEFAULT_DAY_START).toBe('07:00')
    expect(DEFAULT_NIGHT_START).toBe('19:00')
    for (const key of SHARED_KEYS) expect(isSharedKey(key)).toBe(true)
    expect(isSharedKey('list.swatches')).toBe(false)
    expect(isSharedKey('futureKey')).toBe(false)
  })

  it('validates unit, sleepGoalAuto and sleepGoalHours', () => {
    for (const [key, value] of [['unit', 'oz'], ['unit', 'ml'], ['sleepGoalAuto', 'on'], ['sleepGoalAuto', 'off'], ['sleepGoalHours', '1'], ['sleepGoalHours', '14.5'], ['sleepGoalHours', '24']] as const) {
      expect(SharedSetting.safeParse({ key, value }).success).toBe(true)
    }
    for (const [key, value] of [['unit', 'g'], ['sleepGoalAuto', 'yes'], ['sleepGoalHours', '0.5'], ['sleepGoalHours', '25'], ['sleepGoalHours', 'x']] as const) {
      expect(SharedSetting.safeParse({ key, value }).success).toBe(false)
    }
  })

  it('validates list values and requires a base on list changes', () => {
    const ok = (value: string) => SharedSetting.safeParse({ key: 'list.meds', value }).success
    expect(ok('[]')).toBe(true)
    expect(ok('["Tylenol","Vitamin D"]')).toBe(true)
    expect(ok('["Tylenol","Tylenol"]')).toBe(false)
    expect(ok('["' + 'x'.repeat(31) + '"]')).toBe(false)
    expect(ok('[1]')).toBe(false)
    expect(ok('nope')).toBe(false)
    expect(ok(JSON.stringify(Array.from({ length: 100 }, (_, i) => `m${i}`)))).toBe(true)
    expect(ok(JSON.stringify(Array.from({ length: 101 }, (_, i) => `m${i}`)))).toBe(false)
    expect(SharedSetting.safeParse({ key: 'list.amountsOz', value: '["0"]' }).success).toBe(false)
    expect(SettingChange.safeParse({ key: 'list.meds', value: '[]', onlyIfMissing: false }).success).toBe(false)
    expect(SettingChange.safeParse({ key: 'list.meds', value: '[]', base: '[1]', onlyIfMissing: false }).success).toBe(false)
    const parsed = SettingChange.parse({ key: 'list.meds', value: '[]', base: '["Tylenol"]', onlyIfMissing: false })
    expect(parsed.base).toBe('["Tylenol"]')
    expect(SettingChange.safeParse({ key: 'unit', value: 'x'.repeat(61), onlyIfMissing: false }).success).toBe(false)
  })

  it('validates the legacy keys', () => {
    expect(SharedSetting.safeParse({ key: 'baby', value: 'Lily' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'baby', value: '   ' }).success).toBe(false)
    expect(SharedSetting.safeParse({ key: 'birth', value: '' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'birth', value: '2026-06-20' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'birth', value: '2026/06/20' }).success).toBe(false)
    expect(SharedSetting.safeParse({ key: 'tummyGoal', value: '30' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'tummyGoal', value: '30m' }).success).toBe(false)
    expect(SharedSetting.safeParse({ key: 'babySex', value: '' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'babySex', value: 'girl' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'babySex', value: 'boy' }).success).toBe(true)
    expect(SharedSetting.safeParse({ key: 'babySex', value: 'other' }).success).toBe(false)
  })

  it('validates dayStart and nightStart as 24-hour HH:MM', () => {
    for (const key of ['dayStart', 'nightStart'] as const) {
      for (const value of ['00:00', '07:00', '19:30', '23:59']) {
        expect(SharedSetting.safeParse({ key, value }).success).toBe(true)
      }
      for (const value of ['', '7:00', '24:00', '12:60', '07:00:00', ' 07:00', '07:00 ', 'ab:cd']) {
        expect(SharedSetting.safeParse({ key, value }).success).toBe(false)
      }
    }
  })

  it('validates wakeWindows as empty or 4 comma-separated slots of empty or 15..720', () => {
    for (const value of ['', ',,,', '15,720,15,720', '60,90,120,150', '60,,,150', ',90,,', '15,,,']) {
      expect(SharedSetting.safeParse({ key: 'wakeWindows', value }).success).toBe(true)
    }
    for (const value of [
      '14,90,120,150',
      '60,721,120,150',
      '015,90,120,150',
      '060,90,120,150',
      ' 60,90,120,150',
      '60, 90,120,150',
      '60,90,120',
      '60,90,120,150,180',
      '60',
      '-15,90,120,150',
      '60.5,90,120,150',
      'abc,90,120,150',
    ]) {
      expect(SharedSetting.safeParse({ key: 'wakeWindows', value }).success).toBe(false)
    }
  })

  it('validates napLength as empty or integer 10..240', () => {
    for (const value of ['', '10', '60', '240']) {
      expect(SharedSetting.safeParse({ key: 'napLength', value }).success).toBe(true)
    }
    for (const value of ['9', '241', '010', '060', ' 60', '60 ', '-10', '60.5', 'abc']) {
      expect(SharedSetting.safeParse({ key: 'napLength', value }).success).toBe(false)
    }
  })

  it('validates SettingChange for the schedule keys', () => {
    expect(SettingChange.safeParse({ key: 'dayStart', value: '06:30', onlyIfMissing: false }).success).toBe(true)
    expect(SettingChange.safeParse({ key: 'wakeWindows', value: '60,90,120,150', onlyIfMissing: true }).success).toBe(true)
    expect(SettingChange.safeParse({ key: 'napLength', value: '', onlyIfMissing: false }).success).toBe(true)
    expect(SettingChange.safeParse({ key: 'dayStart', value: '25:00', onlyIfMissing: false }).success).toBe(false)
    expect(SettingChange.safeParse({ key: 'napLength', value: '9', onlyIfMissing: false }).success).toBe(false)
  })
})

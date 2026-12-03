import { describe, expect, it } from 'vitest'
import { blurName, changedNapLength, changedWakeWindows, hoursError, hoursMessage, syncDraft } from './scheduleDrafts'

describe('changedWakeWindows', () => {
  it('saves nothing when blank fields are left blank', () => {
    expect(changedWakeWindows('', [null, null, null, null])).toBeUndefined()
    expect(changedWakeWindows(',,,', [null, null, null, null])).toBeUndefined()
  })

  it('saves nothing when the windows are the same', () => {
    expect(changedWakeWindows('90,,,180', [90, null, null, 180])).toBeUndefined()
  })

  it('returns the new value, including a cleared one', () => {
    expect(changedWakeWindows('', [90, null, null, null])).toBe('90,,,')
    expect(changedWakeWindows('90,,,', [null, null, null, null])).toBe('')
  })
})

describe('changedNapLength', () => {
  it('saves nothing when unchanged', () => {
    expect(changedNapLength('', null)).toBeUndefined()
    expect(changedNapLength('45', 45)).toBeUndefined()
  })

  it('returns the new value, including a cleared one', () => {
    expect(changedNapLength('', 45)).toBe('45')
    expect(changedNapLength('45', null)).toBe('')
  })
})

describe('blurName', () => {
  it('saves nothing for a blank, padded-only or unchanged draft', () => {
    for (const draft of ['', '   ', '  Sam ', 'Sam']) {
      expect(blurName('Sam', draft)).toStrictEqual({ state: { base: 'Sam', draft: 'Sam' } })
    }
  })

  it('saves the trimmed new name', () => {
    expect(blurName('Sam', ' Alex ')).toStrictEqual({ state: { base: 'Alex', draft: 'Alex' }, save: 'Alex' })
  })

  it('does not bring back an old draft if the name is later renamed back', () => {
    expect(syncDraft(blurName('Sam', 'Alex').state, 'Sam').draft).toBe('Sam')
  })
})

describe('hoursError', () => {
  it('rejects a day start at or after the night start', () => {
    expect(hoursError('20:00', '19:00')).toBe('Day start must be earlier than night start.')
    expect(hoursError('19:00', '19:00')).toBe('Day start must be earlier than night start.')
  })

  it('accepts a day start before the night start', () => {
    expect(hoursError('07:00', '19:00')).toBeUndefined()
  })

  it('asks for both times when one is missing', () => {
    expect(hoursError('', '19:00')).toBe('Enter both a day start time and a night start time.')
    expect(hoursError('07:00', '')).toBe('Enter both a day start time and a night start time.')
  })
})

describe('syncDraft', () => {
  it('drops the typing for good once the saved value changes, even if it is changed back', () => {
    const typing = { base: 'Sam', draft: 'Sammy' }
    expect(syncDraft(typing, 'Sam')).toBe(typing)
    const renamed = syncDraft(typing, 'Alex')
    const back = syncDraft(renamed, 'Sam')
    expect(back).toStrictEqual({ base: 'Sam', draft: 'Sam' })
    expect(blurName('Sam', back.draft).save).toBeUndefined()
  })
})

describe('hoursMessage', () => {
  const order = 'Day start must be earlier than night start.'
  const using = ' Using 07:00 and 19:00 until this is fixed.'

  it('is empty when the saved pair is good and nothing typed is wrong', () => {
    expect(hoursMessage(undefined, '07:00', '19:00')).toBeUndefined()
  })

  it('does not announce an error that comes from the saved pair', () => {
    expect(hoursMessage(undefined, '20:00', '19:00')).toStrictEqual({ text: order + using, typed: false })
  })

  it('announces a typing error, keeping the fallback note while the saved pair is bad', () => {
    expect(hoursMessage(order, '07:00', '19:00')).toStrictEqual({ text: order, typed: true })
    expect(hoursMessage(order, '20:00', '19:00')).toStrictEqual({ text: order + using, typed: true })
  })

  it('names the values parseSchedule applies', () => {
    expect(hoursMessage(undefined, '20:00', '19:00')?.text).toContain('Using 07:00 and 19:00')
    expect(hoursMessage(undefined, '', '20:00')?.text).toContain('Using 07:00 and 20:00')
  })
})

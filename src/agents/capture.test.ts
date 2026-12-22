import { describe, expect, it } from 'vitest'
import { parseLog, resolveTime } from './capture'

// Local time 2026-10-22 16:10
const now = new Date(2026, 9, 22, 16, 10)
const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()

describe('parseLog', () => {
  it('turns one sentence into several events', () => {
    const { drafts, unsure } = parseLog("fed 120 ml at 3, she's down now", now)
    expect(unsure).toEqual([])
    expect(drafts).toEqual([
      { kind: 'feed', at: at(15), method: 'bottle', amountMl: 120, side: undefined },
      { kind: 'sleep', at: now.getTime(), phase: 'start' },
    ])
  })

  it('converts ounces and reads breastfeeding sides', () => {
    expect(parseLog('bottle 4oz', now).drafts[0]).toMatchObject({ method: 'bottle', amountMl: 118 })
    expect(parseLog('nursed left side 20 min ago', now).drafts[0]).toMatchObject({
      method: 'breast',
      side: 'left',
      at: now.getTime() - 20 * 60_000,
    })
  })

  it('reads "drank" as a bottle, as parents say it to a voice assistant', () => {
    expect(parseLog('she drank 4 ounces', now)).toMatchObject({ drafts: [{ kind: 'feed', method: 'bottle', amountMl: 118 }], unsure: [] })
    expect(parseLog('drank 90 ml at 3', now).drafts[0]).toMatchObject({ method: 'bottle', amountMl: 90, at: at(15) })
  })

  it('keeps a wet and dirty diaper as one event', () => {
    expect(parseLog('wet and dirty diaper', now).drafts).toEqual([
      { kind: 'diaper', at: now.getTime(), contents: 'both' },
    ])
  })

  it('carries a stated time to the clauses after it', () => {
    const { drafts } = parseLog('woke at 2:30, wet diaper', now)
    expect(drafts.map((d) => [d.kind, d.at])).toEqual([
      ['sleep', at(14, 30)],
      ['diaper', at(14, 30)],
    ])
  })

  it('logs medicine with a dose', () => {
    expect(parseLog('gave tylenol 2.5 ml', now).drafts[0]).toMatchObject({ kind: 'med', name: 'tylenol', doseMl: 2.5 })
  })

  it('logs tummy time and other activities with a duration', () => {
    expect(parseLog('tummy time 5 min', now).drafts).toEqual([
      { kind: 'activity', at: now.getTime(), type: 'tummy', durationMin: 5 },
    ])
    expect(parseLog('bath at 3', now).drafts).toEqual([{ kind: 'activity', at: at(15), type: 'bath', durationMin: undefined }])
    expect(parseLog('played outside for 1 hour', now).drafts[0]).toMatchObject({ type: 'outdoor', durationMin: 60 })
  })

  it('tells physical activities apart from outings', () => {
    expect(parseLog('crawled 10 min', now).drafts[0]).toMatchObject({ type: 'crawl', durationMin: 10 })
    expect(parseLog('swimming 20 minutes', now).drafts[0]).toMatchObject({ type: 'swim', durationMin: 20 })
    expect(parseLog('walking around the house', now).drafts[0]).toMatchObject({ type: 'walk' })
    expect(parseLog('went for a walk', now).drafts[0]).toMatchObject({ type: 'outdoor' })
  })

  it('does not read "5 min ago" as a duration', () => {
    expect(parseLog('tummy time 5 min ago', now).drafts).toEqual([
      { kind: 'activity', at: now.getTime() - 5 * 60_000, type: 'tummy', durationMin: undefined },
    ])
  })

  it('logs pumping and does not count it as a feed', () => {
    expect(parseLog('pumped 4 oz left', now).drafts).toEqual([
      { kind: 'pump', at: now.getTime(), amountMl: 118, side: 'left', durationMin: undefined },
    ])
    expect(parseLog('breast pump 20 min', now).drafts.map((d) => d.kind)).toEqual(['pump'])
  })

  it('returns what it could not understand instead of guessing', () => {
    expect(parseLog('grandma visited', now)).toEqual({ drafts: [], unsure: ['grandma visited'] })
  })

  it('matches active custom trackers only when no built-in rule matched', () => {
    const trackers = [
      { id: 'music', label: 'Music time', measure: 'minutes' as const, unit: '', icon: 'face', color: 'sage', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: false, sort: 10, schedule: '' },
      { id: 'books', label: 'Books', measure: 'count' as const, unit: '', icon: 'spark', color: 'lilac', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: false, sort: 20, schedule: '' },
      { id: 'probiotic', label: 'Probiotic drops', measure: 'done' as const, unit: '', icon: 'pill', color: 'oat', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: false, sort: 30, schedule: '' },
      { id: 'temp', label: 'Temp', measure: 'number' as const, unit: '°F', icon: 'ruler', color: 'sage', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: false, sort: 40, schedule: '' },
      { id: 'hidden-one', label: 'Secret', measure: 'done' as const, unit: '', icon: 'face', color: 'sage', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'hidden' as const, pinned: false, sort: 50, schedule: '' },
      { id: 'feed-shadow', label: 'Bottle', measure: 'count' as const, unit: '', icon: 'bottle', color: 'feed', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: false, sort: 60, schedule: '' },
    ]
    expect(parseLog('music time 15 min', now, trackers).drafts).toEqual([{ kind: 'activity', at: now.getTime(), type: 'music', durationMin: 15 }])
    expect(parseLog('read 2 books', now, trackers).drafts).toEqual([{ kind: 'track', at: now.getTime(), trackerId: 'books', label: 'Books', measure: 'count', value: 2 }])
    expect(parseLog('probiotic drops', now, trackers).drafts).toEqual([{ kind: 'track', at: now.getTime(), trackerId: 'probiotic', label: 'Probiotic drops', measure: 'done', value: 1 }])
    expect(parseLog('temp 98.6', now, trackers).drafts).toEqual([{ kind: 'track', at: now.getTime(), trackerId: 'temp', label: 'Temp', measure: 'number', value: 98.6, unit: '°F' }])
    expect(parseLog('temp', now, trackers)).toEqual({ drafts: [], unsure: ['temp'] })
    expect(parseLog('secret', now, trackers)).toEqual({ drafts: [], unsure: ['secret'] })
    // Built-in bottle rule wins over custom tracker with the same label.
    expect(parseLog('bottle 4oz', now, trackers).drafts[0]).toMatchObject({ kind: 'feed', method: 'bottle', amountMl: 118 })
  })
})

describe('resolveTime', () => {
  it('picks the most recent past occurrence of an ambiguous hour', () => {
    expect(resolveTime('at 3', now)).toBe(at(15))
    expect(resolveTime('at 5', now)).toBe(at(5))
    expect(resolveTime('at 11pm', now)).toBe(at(23, 0, 21))
  })

  it('handles relative times and no time at all', () => {
    expect(resolveTime('2 hours ago', now)).toBe(now.getTime() - 2 * 3_600_000)
    expect(resolveTime('fed', now)).toBeUndefined()
  })
})

describe('temperature', () => {
  const temp = (text: string) => parseLog(text, now).drafts

  it('logs a reading on the Temperature tracker, in the unit said or the one that fits', () => {
    expect(temp('temp 100.4')).toEqual([{ kind: 'track', at: now.getTime(), trackerId: 'temperature', label: 'Temperature', measure: 'number', value: 100.4, unit: '°F' }])
    expect(temp('temperature 38.5 c')[0]).toMatchObject({ value: 38.5, unit: '°C' })
    expect(temp('she has a fever of 101.2F')[0]).toMatchObject({ value: 101.2, unit: '°F' })
  })
  it('does not guess a number that cannot be a temperature', () => {
    expect(parseLog('temp 400', now)).toEqual({ drafts: [], unsure: ['temp 400'] })
    expect(parseLog('has a fever', now).drafts).toEqual([])
  })
  it('keeps a medicine and a temperature in one line apart', () => {
    const { drafts } = parseLog('gave tylenol 2.5 ml, temp 101', now)
    expect(drafts.map((d) => d.kind)).toEqual(['med', 'track'])
  })
})

describe('poop colour and texture', () => {
  it('puts them in the diaper note, and yellow seedy poop is just a dirty diaper', () => {
    expect(parseLog('yellow seedy poop', now)).toEqual({ drafts: [{ kind: 'diaper', at: now.getTime(), contents: 'dirty', note: 'Yellow, Seedy' }], unsure: [] })
    expect(parseLog('wet and dirty diaper, green runny', now).drafts[0]).toMatchObject({ kind: 'diaper' })
    expect(parseLog('black poop', now).drafts[0]).toMatchObject({ contents: 'dirty', note: 'Black' })
  })
  it('adds nothing to a plain diaper', () => {
    expect(parseLog('wet diaper', now).drafts).toEqual([{ kind: 'diaper', at: now.getTime(), contents: 'wet' }])
  })
})

describe('pumping and an earlier nursing session', () => {
  it('reads a pump with minutes and an amount', () => {
    expect(parseLog('pumped 15 min 90 ml', now).drafts[0]).toMatchObject({ kind: 'pump', durationMin: 15, amountMl: 90 })
  })
  it('reads minutes on each side', () => {
    expect(parseLog('nursed 10 min left 8 min right at 3', now).drafts[0]).toMatchObject({
      kind: 'feed', method: 'breast', side: 'both', leftMin: 10, rightMin: 8, durationMin: 18, at: at(15),
    })
    expect(parseLog('nursed right 12 minutes', now).drafts[0]).toMatchObject({ side: 'right', rightMin: 12, durationMin: 12 })
  })
  it('does not take "20 min ago" for a side length', () => {
    expect(parseLog('nursed left side 20 min ago', now).drafts[0]).toMatchObject({ method: 'breast', side: 'left', at: now.getTime() - 20 * 60_000 })
    expect(parseLog('nursed left side 20 min ago', now).drafts[0]).not.toHaveProperty('leftMin')
  })
})

describe('a medicine course', () => {
  it('starts a course from one sentence', () => {
    const { courses, drafts } = parseLog('started amoxicillin for 10 days 3 times a day with food', now)
    expect(courses).toEqual([{ name: 'Amoxicillin', days: 10, perDay: 3, note: 'with food' }])
    expect(drafts).toEqual([])
  })
  it('reads twice daily', () => {
    expect(parseLog('antibiotic course 7 days twice daily', now).courses).toEqual([{ name: 'Antibiotic', days: 7, perDay: 2, note: '' }])
  })
  it('needs a length in days, and a plain dose is not a course', () => {
    expect(parseLog('gave tylenol 2.5 ml', now).courses).toBeUndefined()
  })
})

describe('parseLog with the trackers the app passes, and ordinary sentences', () => {
  const now = new Date(2026, 9, 22, 16, 10)
  const seeded = [{ id: 'temperature', label: 'Temperature', measure: 'number' as const, unit: '°F', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse' as const, alertHaptic: 'success' as const, alertHapticPattern: '', alertMessage: '', state: 'active' as const, pinned: true, sort: 10, schedule: '' }]
  const first = (text: string) => parseLog(text, now, seeded).drafts[0]

  it('keeps Celsius readings Celsius with the seeded tracker', () => {
    expect(first('temperature 38.5')).toMatchObject({ value: 38.5, unit: '°C' })
    expect(first('temperature 38.5 c')).toMatchObject({ value: 38.5, unit: '°C' })
    expect(first('her temperature was 101.2 F')).toMatchObject({ value: 101.2, unit: '°F' })
  })

  it.each(['room temperature 72', 'bath temp 37 c', 'fed at room temp 90 ml'])('logs no temperature from "%s"', (text) => {
    expect(parseLog(text, now, seeded).drafts.filter((d) => d.kind === 'track')).toEqual([])
  })

  it('uses each nursing number once and only for minutes', () => {
    expect(first('nursed left 10 right 5')).toMatchObject({ side: 'both', leftMin: 10, rightMin: 5, durationMin: 15 })
    expect(first('nursed both sides 20 min')).toMatchObject({ side: 'both', durationMin: 20 })
    expect(first('breastfed 10 min each side')).toMatchObject({ side: 'both', leftMin: 10, rightMin: 10, durationMin: 20 })
    expect(first('nursed right 1 hour')).not.toHaveProperty('durationMin', 1)
    expect(first('nursed left 3 oz')).not.toHaveProperty('leftMin')
  })

  it('takes a stool colour only from words about the poop', () => {
    expect(first('poop on the red rug')).not.toHaveProperty('note')
    expect(first('poop was green and runny')).toMatchObject({ note: 'Green, Runny' })
    expect(first('black poop')).toMatchObject({ note: 'Black' })
  })

  it.each([
    'started day care 5 days 2 times a day',
    'started solids for 3 days twice a day',
    'started amoxicillin for 3 days 6 times a day',
    'started amoxicillin for 90 days twice a day',
  ])('starts no course from "%s"', (text) => {
    expect(parseLog(text, now).courses).toBeUndefined()
  })

  it('reads the medicine after "taking"', () => {
    expect(parseLog('started taking amoxicillin 10 days twice a day', now).courses).toMatchObject([{ name: 'Amoxicillin' }])
  })

  it.each(['nursed on demand for 2 days 4 times a day', 'started teething for 3 days once a day', 'on hold for 2 days once a day', 'started swimming for 5 days once a day'])(
    'starts no course without a sign of medicine: "%s"',
    (text) => expect(parseLog(text, now, seeded).courses).toBeUndefined(),
  )

  it('keeps the rest of a sentence that also starts a course, and its dose', () => {
    const res = parseLog('fed 120 ml and started amoxicillin 5 ml for 10 days twice a day', now, seeded)
    expect(res.courses).toEqual([{ name: 'Amoxicillin', days: 10, perDay: 2, note: '', doseMl: 5 }])
    expect(res.drafts).toMatchObject([{ kind: 'feed', amountMl: 120 }])
    expect(parseLog('temp 101 and started cefdinir for 10 days once a day', now, seeded).drafts).toMatchObject([{ kind: 'track', value: 101 }])
    expect(parseLog('started omnicef course 7 days twice a day', now, seeded).courses).toMatchObject([{ name: 'Omnicef' }])
  })

  it.each([
    ['temp 99,5', 99.5],
    ['temp 38,2 c', 38.2],
    ['fever of 39,5', 39.5],
  ])('reads the decimal comma in "%s"', (text, value) => {
    expect(parseLog(text, now, seeded)).toMatchObject({ drafts: [{ value }], unsure: [] })
  })

  it('reads stool words on both sides of the noun and skips diaper cream', () => {
    expect(first('wet and dirty diaper very soft yellow')).toMatchObject({ note: 'Yellow, Soft' })
    expect(first('dirty diaper very runny green')).toMatchObject({ note: 'Green, Runny' })
    expect(first('white diaper cream on dirty diaper')).not.toHaveProperty('note')
    expect(first('nursed each side 10 min')).toMatchObject({ leftMin: 10, rightMin: 10 })
  })

  it('stays fast on long hostile text', () => {
    const started = performance.now()
    for (const part of ['a-', 'wet ', 'temp ', 'left 1', 'started a', '1 min ']) parseLog(part.repeat(20_000), now, seeded)
    expect(performance.now() - started).toBeLessThan(1500)
  })
})

describe('a course said twice', () => {
  it('is understood once', () => {
    expect(parseLog('started amoxicillin for 10 days twice a day, started amoxicillin for 10 days twice a day', new Date(2026, 11, 10, 9)).courses).toHaveLength(1)
  })

  it('flags the second saying, which may not agree with the first', () => {
    const said = parseLog('started amoxicillin for 10 days twice a day, started amoxicillin for 5 days once a day', new Date(2026, 11, 10, 9))
    expect(said.courses).toHaveLength(1)
    expect(said.unsure).toEqual(['started amoxicillin for 5 days once a day'])
  })
})

describe('a course of a two-word medicine', () => {
  it('is read by its whole name', () => {
    const now = new Date(2026, 11, 10, 9)
    expect(parseLog('started vitamin d 1 ml for 30 days once a day', now).courses).toEqual([{ name: 'Vitamin D', days: 30, perDay: 1, note: '', doseMl: 1 }])
    expect(parseLog('started gripe water for 5 days twice a day', now).courses?.[0].name).toBe('Gripe water')
  })
})

describe('drops that are not vitamin d', () => {
  it.each(['started eye drops for 7 days twice a day', 'started gas drops for 7 days twice a day'])('makes no course named after half the words of "%s"', (said) => {
    expect(parseLog(said, new Date(2026, 11, 10, 9)).courses?.[0]?.name ?? '').not.toMatch(/^(Eye|Gas)$/)
  })
})

describe('a course of vitamin d as parents say it', () => {
  it.each(['started vitamin d3 for 30 days once a day', 'started vitamin d drops for 30 days once a day', 'started vitamin d3 drops 1 ml for 30 days once a day'])('reads "%s"', (said) => {
    expect(parseLog(said, new Date(2026, 11, 10, 9)).courses?.[0].name).toMatch(/^Vitamin D3?$/)
  })
})

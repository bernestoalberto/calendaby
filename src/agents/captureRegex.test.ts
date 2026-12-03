import { describe, expect, it } from 'vitest'
import { AGO, AMOUNT, DOSE_ML, DURATION, KG, LB, parseLog, resolveTime, SIZE } from './capture'

const now = new Date(2026, 5, 15, 16, 0)
const MINUTE = 60_000

const first = (text: string) => parseLog(text, now).drafts[0]
const dose = (text: string) => {
  const d = first(`tylenol ${text}`)
  return d?.kind === 'med' ? d.doseMl : 'no med'
}
const amount = (text: string) => {
  const d = first(`bottle ${text}`)
  return d?.kind === 'feed' ? d.amountMl : 'no feed'
}
const duration = (text: string) => {
  const d = first(`tummy ${text}`)
  return d?.kind === 'activity' ? d.durationMin : 'no activity'
}
const minutesAgo = (text: string) => {
  const t = resolveTime(text, now)
  return t === undefined ? undefined : (now.getTime() - t) / MINUTE
}

describe('dose in ml', () => {
  it.each([
    ['5ml', 5],
    ['5 ml', 5],
    ['5    ml', 5],
    ['2.5ml', 2.5],
    ['12.25 ML', 12.25],
    ['1.2.5 ml', 2.5],
    ['.5 ml', 5],
    ['x5ml', 5],
    ['2 x 5 ml', 5],
    ['5 mls', undefined],
    ['5 oz', undefined],
    ['5 m l', undefined],
    ['ml 5', undefined],
  ])('%s', (text, expected) => expect(dose(text)).toBe(expected))
})

describe('feed amount', () => {
  it.each([
    ['120ml', 120],
    ['120    ML', 120],
    ['4oz', 118],
    ['1 ounce', 30],
    ['4 ounces', 118],
    ['2.5 oz', 74],
    ['1.2.3 ml', 2.3],
    ['a120ml', 120],
    ['5 min 90 ml', 90],
    ['120 mls', undefined],
    ['4 ozs', undefined],
    ['ml 120', undefined],
  ])('%s', (text, expected) => expect(amount(text)).toBe(expected))
})

describe('duration', () => {
  it.each([
    ['5m', 5],
    ['5 min', 5],
    ['5    MINS', 5],
    ['1 minute', 1],
    ['7 minutes', 7],
    ['1h', 60],
    ['2 hr', 120],
    ['2 hrs', 120],
    ['1 hour', 60],
    ['2 hours', 120],
    ['1.5 hours', 300],
    ['a5min', 5],
    ['5 min ago 10 min', 10],
    ['5 minx', undefined],
    ['5 ml', undefined],
    ['5 min ago', undefined],
    ['12 min    ago', undefined],
    ['5 min agony', undefined],
  ])('%s', (text, expected) => expect(duration(text)).toBe(expected))
})

describe('time ago', () => {
  it.each([
    ['20m ago', 20],
    ['20 min ago', 20],
    ['20    MINS    AGO', 20],
    ['3 minutes ago', 3],
    ['2h ago', 120],
    ['1 hr ago', 60],
    ['2 hrs ago', 120],
    ['1 hour ago', 60],
    ['2 hours ago', 120],
    ['1.5 h ago', 300],
    ['x20 min ago', 20],
    ['1 minute ago', undefined],
    ['20 min agony', undefined],
    ['20 minago', undefined],
    ['20 min', undefined],
  ])('%s', (text, expected) => expect(minutesAgo(text)).toBe(expected))
})

describe('long adversarial input', () => {
  const N = 50_000
  const LIMIT_MS = 250
  const inputs = ['1'.repeat(N), `1${' '.repeat(N)}x`, `1.${'1'.repeat(N)}`, `1 min${' '.repeat(N)}x`, '1 '.repeat(N)]

  it.each([
    ['DOSE_ML', DOSE_ML],
    ['AGO', AGO],
    ['DURATION', DURATION],
    ['AMOUNT', AMOUNT],
  ])('%s finishes quickly', (_name, regex) => {
    const start = performance.now()
    for (const input of inputs) regex.exec(input)
    expect(performance.now() - start).toBeLessThan(LIMIT_MS)
  })
})

describe('measure captures', () => {
  const groups = (regex: RegExp, text: string) => regex.exec(text)?.slice(1)

  it.each([
    [SIZE, '62cm', ['62', 'cm']],
    [SIZE, 'x 62,5    centimetres', ['62,5', 'centimetres']],
    [SIZE, '1.2.5 inches', ['2.5', 'inches']],
    [SIZE, 'a16inch', ['16', 'inch']],
    [SIZE, '4 in', undefined],
    [SIZE, '62 cms', undefined],
    [KG, '6kg', ['6']],
    [KG, 'weighed 6,25  kilos', ['6,25']],
    [KG, '1.2.3 kilograms', ['2.3']],
    [KG, '6 kgs', undefined],
    [LB, '8lb', ['8', undefined]],
    [LB, '8 lbs 11 oz', ['8', '11']],
    [LB, 'x8,5 pounds and 2,5 ounces', ['8,5', '2,5']],
    [LB, '8 lb11oz', undefined],
    [LB, '8 lb 11 ozs', ['8', undefined]],
    [LB, '8 lbx', undefined],
  ])('%s on %s', (regex, text, expected) => expect(groups(regex, text)).toEqual(expected))

  it('keeps the comma clause split and the head removal', () => {
    expect(first('6,2 kg')).toMatchObject({ kind: 'measure', weightG: 2000 })
    expect(first('head 41 cm 62 cm 6 kg')).toMatchObject({ headMm: 410, lengthMm: 620, weightG: 6000 })
  })
})

describe('iOS 15 and linear measures', () => {
  const N = 50_000
  const LIMIT_MS = 250
  const inputs = ['1'.repeat(N), `1${' '.repeat(N)}x`, `1,${'1'.repeat(N)}`, `1 lb${' '.repeat(N)}x`, '1 '.repeat(N)]

  it.each([DOSE_ML, AGO, DURATION, AMOUNT, SIZE, KG, LB])('%s has no lookbehind', (regex) => {
    expect(regex.source).not.toMatch(/\(\?<[=!]/)
  })

  it.each([SIZE, KG, LB])('%s finishes quickly', (regex) => {
    const start = performance.now()
    for (const input of inputs) regex.exec(input)
    expect(performance.now() - start).toBeLessThan(LIMIT_MS)
  })
})

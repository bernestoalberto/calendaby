import { describe, expect, it } from 'vitest'
import { AGO, AMOUNT, DECIMAL_COMMA_RUN, DOSE_ML, DURATION, KG, LB, parseLog, resolveTime, SIZE } from './capture'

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

  it('reads a decimal comma before a unit and keeps the head removal', () => {
    expect(first('6,2 kg')).toMatchObject({ kind: 'measure', weightG: 6200 })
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

describe('decimal comma', () => {
  const drafts = (text: string) => parseLog(text, now).drafts

  it.each([
    ['6,2 kg', { weightG: 6200 }],
    ['6,25kg', { weightG: 6250 }],
    ['8,5 lb', { weightG: 3856 }],
    ['8 lb 2,5 oz', { weightG: 3700 }],
    ['62,5 cm', { lengthMm: 625 }],
    ['head 38,5 cm', { headMm: 385 }],
    ['head 16,5 inches', { headMm: 419 }],
    ['head 38,5 cm, 6,2 kg', { headMm: 385, weightG: 6200 }],
    ['head 38,5 cm,6,2 kg', { headMm: 385, weightG: 6200 }],
    ['bottle 2,5 OZ', { kind: 'feed', amountMl: 74 }],
    ['bottle 2,5 ml', { kind: 'feed', amountMl: 2.5 }],
    ['pumped 2,5 oz', { kind: 'pump', amountMl: 74 }],
    ['gave tylenol 2,5 ml', { kind: 'med', doseMl: 2.5 }],
  ])('%s', (text, expected) => {
    expect(drafts(text)).toHaveLength(1)
    expect(drafts(text)[0]).toMatchObject(expected)
  })

  it('splits after the unit in "8 lb,2,5 oz"', () => {
    expect(parseLog('8 lb,2,5 oz', now)).toMatchObject({ drafts: [{ weightG: 3629 }], unsure: ['2.5 oz'] })
  })

  it('reads both amounts in "1,5 oz,2,5 oz"', () => {
    expect(parseLog('bottle 1,5 oz,bottle 2,5 oz', now).drafts).toMatchObject([{ amountMl: 44 }, { amountMl: 74 }])
    expect(parseLog('1,5 oz,2,5 oz', now)).toMatchObject({ drafts: [], unsure: ['1.5 oz', '2.5 oz'] })
  })

  it.each(['bottle 4 oz, wet diaper', 'bottle 4,wet diaper'])('still splits %s', (text) => {
    expect(drafts(text).map((d) => d.kind)).toEqual(['feed', 'diaper'])
  })

  const bottle = (amountMl?: number) => ({ kind: 'feed', method: 'bottle', amountMl })
  const kg2 = { kind: 'measure', weightG: 2000 }

  // Expected values are what the parser returned before decimal commas were read.
  it.each([
    ['fed at 3:30,90 ml', [bottle()], ['90 ml']],
    ['6.5,2 oz', [], ['6.5', '2 oz']],
    ['at 3,5,90 ml', [], ['at 3', '5', '90 ml']],
    ['1,2,3 oz', [], ['1', '2', '3 oz']],
    ['fed at 3,90 ml bottle', [bottle(), bottle(90)], []],
    ['fed at 5,30 min nap', [bottle(), { kind: 'sleep', phase: 'start' }], []],
    ['bottle 1,000 ml', [bottle()], ['000 ml']],
    ['weighed 6,250 kg', [], ['weighed 6', '250 kg']],
    ['6, 2 kg', [kg2], ['6']],
    ['6,2', [], ['6', '2']],
    ['weighed at 6,2 kg', [kg2], ['weighed at 6']],
  ])('leaves %s unchanged', (text, expected, unsure) => {
    const found = parseLog(text, now)
    expect(found.drafts.map((d) => ({ ...d, at: undefined }))).toEqual(expected)
    expect(found.unsure).toEqual(unsure)
  })

  it('has no lookbehind and finishes quickly', () => {
    const N = 50_000
    expect(DECIMAL_COMMA_RUN.source).not.toMatch(/\(\?<[=!]/)
    const inputs = ['1'.repeat(N), '1,'.repeat(N), `1${' '.repeat(N)}x`, `at${' '.repeat(N)}x`, 'at '.repeat(N)]
    const start = performance.now()
    for (const input of inputs) input.replace(DECIMAL_COMMA_RUN, '$&')
    expect(performance.now() - start).toBeLessThan(250)
  })
})

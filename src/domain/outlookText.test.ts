import { describe, expect, it } from 'vitest'
import type { BabyEvent, DraftEvent } from './events'
import { briefingAlert } from './notifications'
import { outlook, rangeText, tonightText } from './outlook'
import { DEFAULT_SCHEDULE } from './schedule'

const at = (h: number) => new Date(2026, 9, 22, h).getTime()
const clock = (ms: number) => String(new Date(ms).getHours())

const feedAdvice = (extra: Partial<Extract<DraftEvent, { kind: 'feed' }>>) => {
  const events = [1, 4, 7, 10, 13, 16].map(
    // A bottle with no amount gives neither a side nor a usual amount; solids are left out of the feed forecast.
    (h): BabyEvent => ({ kind: 'feed', at: at(h), method: 'bottle', ...extra, id: `f${h}`, loggedBy: 'dad' }),
  )
  return outlook(events, undefined, undefined, at(17), DEFAULT_SCHEDULE).items.find((i) => i.id === 'feed')?.advice
}

describe('outlook text', () => {
  it('words the feed advice from side, bottle or neither', () => {
    expect(feedAdvice({ method: 'breast', side: 'left' })).toBe('Start on the right side.')
    expect(feedAdvice({ method: 'bottle', amountMl: 120 })).toBe('Usual bottle is about 120 ml.')
    expect(feedAdvice({})).toBe('Watch for early hunger cues: rooting, hands to mouth.')
  })

  it('writes one time or a range', () => {
    expect(rangeText({ from: at(9), to: at(9) }, clock)).toBe('9')
    expect(rangeText({ from: at(9), to: at(10) }, clock)).toBe('9 – 10')
  })

  it.each([
    [0, 'no night feeds', 'no night feeds lately'],
    [1, 'about 1 night feed', 'about 1 night feed'],
    [2, 'about 2 night feeds', 'about 2 night feeds'],
  ])('words %i night feeds', (nightFeeds, briefing, card) => {
    const recent = { nights: 2, nightFeeds, longestStretchMin: 300 }
    expect(tonightText(recent, clock)).toBe(`${card}, longest stretch ~5h`)
    expect(briefingAlert('Maya', '07:30', recent, at(6)).body).toContain(` Lately: ${briefing}, longest stretch ~5h.`)
  })
})

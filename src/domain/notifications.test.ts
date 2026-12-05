import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { BRIEFING_ID, DIAPER_CHECK_ID, FEED_DUE_ID, NAP_DUE_ID, NAP_LEAD_MS, NAP_SOON_ID, NIGHT_BRIEFING_ID, WAKE_SOON_ID, SLEEP_CHECK_ID, briefingAlert, napAlerts, nightBriefingAlert, sleepCheckAlert, smartAlerts } from './notifications'
import { deduceInsights, diaperForecast, feedForecast, sleepForecast } from './predictions'
import { DEFAULT_SCHEDULE, type Schedule } from './schedule'

describe('napAlerts', () => {
  const base = Date.parse('2026-10-22T14:00:00Z')
  const forecast = {
    wakeWindowMin: 90,
    awakeSince: base,
    nextNapAt: base + 90 * 60_000,
  }

  it('schedules both 15-minute wind-down and due-now alerts when ahead of both', () => {
    const alerts = napAlerts('Maya', forecast, false, base + 30 * 60_000)
    expect(alerts).toHaveLength(2)
    expect(alerts[0]).toMatchObject({
      id: NAP_SOON_ID,
      at: forecast.nextNapAt - NAP_LEAD_MS,
      title: 'Maya: nap in 15 minutes',
    })
    expect(alerts[1]).toMatchObject({
      id: NAP_DUE_ID,
      at: forecast.nextNapAt,
      title: 'Maya: nap time',
      body: "It's been 1h 30m since Maya woke up.",
    })
  })

  it('schedules only the due-now alert when less than 15 minutes remain', () => {
    const alerts = napAlerts('Maya', forecast, false, forecast.nextNapAt - 10 * 60_000)
    expect(alerts).toHaveLength(1)
    expect(alerts[0].id).toBe(NAP_DUE_ID)
  })

  it('returns no alerts when asleep, past due, or without a forecast', () => {
    expect(napAlerts('Maya', forecast, true, base)).toEqual([])
    expect(napAlerts('Maya', forecast, false, forecast.nextNapAt)).toEqual([])
    expect(napAlerts('Maya', undefined, false, base)).toEqual([])
  })

  it('uses bedtime wording when forecast.kind is bedtime', () => {
    const alerts = napAlerts('Maya', { ...forecast, kind: 'bedtime' }, false, base + 30 * 60_000)
    expect(alerts[0]).toMatchObject({ id: NAP_SOON_ID, title: 'Maya: bedtime in 15 minutes' })
    expect(alerts[1]).toMatchObject({ id: NAP_DUE_ID, title: 'Maya: bedtime' })
  })

  it('uses napWindDownMin for the wind-down lead time and title', () => {
    const alerts = napAlerts('Maya', forecast, false, base + 30 * 60_000, { napWindDownMin: 25 })
    expect(alerts[0]).toMatchObject({
      id: NAP_SOON_ID,
      at: forecast.nextNapAt - 25 * 60_000,
      title: 'Maya: nap in 25 minutes',
    })
  })

  it('uses predictionLookbackDays in sleepForecast and napWindDownMin in deduceInsights', () => {
    const now = new Date(2026, 9, 22, 13, 0, 0).getTime()
    const day = 24 * 3_600_000
    // Two naps 5 days ago (50m) and two naps 1 day ago (90m).
    const events: BabyEvent[] = [
      { id: 's1', kind: 'sleep', phase: 'start', at: now - 5 * day + 600_000, loggedBy: 'Dad' },
      { id: 's2', kind: 'sleep', phase: 'end', at: now - 5 * day + 600_000 + 50 * 60_000, loggedBy: 'Dad' },
      { id: 's3', kind: 'sleep', phase: 'start', at: now - 5 * day + 10_000_000, loggedBy: 'Dad' },
      { id: 's4', kind: 'sleep', phase: 'end', at: now - 5 * day + 10_000_000 + 50 * 60_000, loggedBy: 'Dad' },
      { id: 's5', kind: 'sleep', phase: 'start', at: now - 1 * day + 600_000, loggedBy: 'Dad' },
      { id: 's6', kind: 'sleep', phase: 'end', at: now - 1 * day + 600_000 + 90 * 60_000, loggedBy: 'Dad' },
      { id: 's7', kind: 'sleep', phase: 'start', at: now - 1 * day + 10_000_000, loggedBy: 'Dad' },
      { id: 's8', kind: 'sleep', phase: 'end', at: now - 1 * day + 10_000_000 + 90 * 60_000, loggedBy: 'Dad' },
      { id: 's9', kind: 'sleep', phase: 'start', at: now - 120 * 60_000, loggedBy: 'Dad' },
      { id: 's10', kind: 'sleep', phase: 'end', at: now - 30 * 60_000, loggedBy: 'Dad' },
    ]
    expect(sleepForecast(events, now, DEFAULT_SCHEDULE, { predictionLookbackDays: 3 }).usualNapMin).toBe(90)
    expect(sleepForecast(events, now, DEFAULT_SCHEDULE, { predictionLookbackDays: 7 }).usualNapMin).toBe(74)

    const hr = 3_600_000
    const insightEvents: BabyEvent[] = [
      { id: 'i0a', kind: 'sleep', phase: 'start', at: now - 7.5 * hr, loggedBy: 'Dad' },
      { id: 'i0b', kind: 'sleep', phase: 'end', at: now - 7 * hr, loggedBy: 'Dad' },
      { id: 'i1', kind: 'sleep', phase: 'start', at: now - 5.5 * hr, loggedBy: 'Dad' },
      { id: 'i2', kind: 'sleep', phase: 'end', at: now - 5 * hr, loggedBy: 'Dad' },
      { id: 'i3', kind: 'sleep', phase: 'start', at: now - 3.5 * hr, loggedBy: 'Dad' },
      { id: 'i4', kind: 'sleep', phase: 'end', at: now - 3 * hr, loggedBy: 'Dad' },
      { id: 'i5', kind: 'sleep', phase: 'start', at: now - 1.5 * hr, loggedBy: 'Dad' },
      { id: 'i6', kind: 'sleep', phase: 'end', at: now - 1 * hr, loggedBy: 'Dad' },
    ]
    const insights = deduceInsights(insightEvents, 'Maya', now, DEFAULT_SCHEDULE, { napWindDownMin: 20, predictionLookbackDays: 7 })
    const nap = insights.find((i) => i.id === 'nap-prediction')
    expect(nap?.advice).toContain('20-minute wind-down')
  })

  it('uses sleepCheck bounds for sleepCheckAlert', () => {
    const start = new Date(2026, 9, 22, 10, 0, 0).getTime()
    const custom = { sleepCheckNapMinHours: 1, sleepCheckNapMaxHours: 5, sleepCheckNapDefaultHours: 2, sleepCheckNightHours: 10 }
    expect(sleepCheckAlert('Maya', start, undefined, start + 1000, DEFAULT_SCHEDULE, custom)?.at).toBe(start + 2 * 3_600_000)
    expect(sleepCheckAlert('Maya', start, 30, start + 1000, DEFAULT_SCHEDULE, custom)?.at).toBe(start + 1 * 3_600_000)
    expect(sleepCheckAlert('Maya', start, 180, start + 1000, DEFAULT_SCHEDULE, custom)?.at).toBe(start + 5 * 3_600_000)
    const nightStart = new Date(2026, 9, 22, 21, 0, 0).getTime()
    expect(sleepCheckAlert('Maya', nightStart, undefined, nightStart + 1000, DEFAULT_SCHEDULE, custom)?.at).toBe(nightStart + 10 * 3_600_000)
  })
})

describe('smart predictions, deductions, and alerts', () => {
  // 1:00 PM local time so daytime checks are deterministic in any US/EU timezone.
  const now = new Date(2026, 9, 22, 13, 0, 0).getTime()
  const hr = 3_600_000
  const min = 60_000

  const events: BabyEvent[] = [
    // 4 sleeps giving 3 wake windows of 2h (120m) and completed daytime naps of 60m
    { id: 's1', kind: 'sleep', phase: 'start', at: now - 11 * hr, loggedBy: 'Dad' },
    { id: 's2', kind: 'sleep', phase: 'end', at: now - 10 * hr, loggedBy: 'Dad' },
    { id: 's3', kind: 'sleep', phase: 'start', at: now - 8 * hr, loggedBy: 'Dad' },
    { id: 's4', kind: 'sleep', phase: 'end', at: now - 7 * hr, loggedBy: 'Dad' },
    { id: 's5', kind: 'sleep', phase: 'start', at: now - 5 * hr, loggedBy: 'Dad' },
    { id: 's6', kind: 'sleep', phase: 'end', at: now - 4 * hr, loggedBy: 'Dad' },
    { id: 's7', kind: 'sleep', phase: 'start', at: now - 2 * hr, loggedBy: 'Dad' },
    { id: 's8', kind: 'sleep', phase: 'end', at: now - 1 * hr, loggedBy: 'Dad' },
    // 3 feeds spaced 3h apart; last one was left breast + bottle history
    { id: 'f1', kind: 'feed', method: 'bottle', amountMl: 120, at: now - 7 * hr, loggedBy: 'Dad' },
    { id: 'f2', kind: 'feed', method: 'bottle', amountMl: 130, at: now - 4 * hr, loggedBy: 'Dad' },
    { id: 'f3', kind: 'feed', method: 'breast', side: 'left', at: now - 1 * hr, loggedBy: 'Mom' },
    // 3 diapers spaced 2h apart
    { id: 'd1', kind: 'diaper', contents: 'wet', at: now - 5 * hr, loggedBy: 'Dad' },
    { id: 'd2', kind: 'diaper', contents: 'wet', at: now - 3 * hr, loggedBy: 'Dad' },
    { id: 'd3', kind: 'diaper', contents: 'both', at: now - 1 * hr, loggedBy: 'Dad' },
  ]

  it('deduces feed interval, usual bottle volume, and next nursing side', () => {
    const feed = feedForecast(events, now)
    expect(feed).toEqual({
      intervalMin: 180,
      lastFeedAt: now - 1 * hr,
      nextFeedAt: now + 2 * hr,
      usualBottleMl: 125,
      nextBreastSide: 'right',
    })
  })

  it('deduces usual nap duration and expected wake time when asleep', () => {
    const asleepEvents: BabyEvent[] = [
      ...events,
      { id: 's9', kind: 'sleep', phase: 'start', at: now - 20 * min, loggedBy: 'Dad' },
    ]
    const sleep = sleepForecast(asleepEvents, now, DEFAULT_SCHEDULE)
    expect(sleep.usualNapMin).toBe(60)
    expect(sleep.expectedWakeAt).toBe(now + 40 * min)

    const alerts = smartAlerts('Maya', asleepEvents, now, DEFAULT_SCHEDULE)
    expect(alerts.map((a) => a.id)).toContain(WAKE_SOON_ID)

    // Parent-set napLength overrides logged average
    const customNap: Schedule = { ...DEFAULT_SCHEDULE, napLength: 90 }
    const customSleep = sleepForecast(asleepEvents, now, customNap)
    expect(customSleep.usualNapMin).toBe(90)
    expect(customSleep.expectedWakeAt).toBe(now + 70 * min)
  })

  it('deduces diaper cadence and schedules nap, feed, and diaper alerts when awake', () => {
    const diaper = diaperForecast(events, now)
    expect(diaper?.intervalMin).toBe(120)

    const alerts = smartAlerts('Maya', events, now, DEFAULT_SCHEDULE)
    expect(alerts.map((a) => a.id)).toEqual([NAP_SOON_ID, NAP_DUE_ID, FEED_DUE_ID, DIAPER_CHECK_ID])
    const defaults = smartAlerts('Maya', events, now, DEFAULT_SCHEDULE, (f) => f === 'alertWindDown')
    expect(defaults.map((a) => a.id)).toEqual([NAP_SOON_ID])

    const insights = deduceInsights(events, 'Maya', now, DEFAULT_SCHEDULE)
    expect(insights.map((i) => i.id)).toContain('nap-prediction')
    expect(insights.map((i) => i.id)).toContain('feed-prediction')
  })

  it('stops feed and diaper alerts at nightStart (19:00 is night under default schedule)', () => {
    // 6:30 PM local time; next feed at 7:30 PM, next diaper at 7:30 PM -> both suppressed under default 19:00 nightStart
    const evening = new Date(2026, 9, 22, 18, 30, 0).getTime()
    const eveningEvents: BabyEvent[] = [
      { id: 'f1', kind: 'feed', method: 'bottle', amountMl: 120, at: evening - 5 * hr, loggedBy: 'Dad' },
      { id: 'f2', kind: 'feed', method: 'bottle', amountMl: 120, at: evening - 3 * hr, loggedBy: 'Dad' },
      { id: 'f3', kind: 'feed', method: 'bottle', amountMl: 120, at: evening - 1 * hr, loggedBy: 'Dad' },
      { id: 'd1', kind: 'diaper', contents: 'wet', at: evening - 5 * hr, loggedBy: 'Dad' },
      { id: 'd2', kind: 'diaper', contents: 'wet', at: evening - 3 * hr, loggedBy: 'Dad' },
      { id: 'd3', kind: 'diaper', contents: 'wet', at: evening - 1 * hr, loggedBy: 'Dad' },
    ]
    expect(smartAlerts('Maya', eveningEvents, evening, DEFAULT_SCHEDULE).map((a) => a.id)).toEqual([])
    // With nightStart at 20:00, 19:30 is daytime so both fire
    const lateNight: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 20 * 60 }
    expect(smartAlerts('Maya', eveningEvents, evening, lateNight).map((a) => a.id)).toEqual([FEED_DUE_ID, DIAPER_CHECK_ID])
  })
})

describe('briefingAlert', () => {
  it('schedules the next morning briefing with recent nights', () => {
    const now = new Date(2026, 9, 22, 9, 0).getTime()
    const alert = briefingAlert('Maya', '07:30', { nights: 3, nightFeeds: 2, longestStretchMin: 300 }, now)
    expect(alert).toMatchObject({ id: BRIEFING_ID, at: new Date(2026, 9, 23, 7, 30).getTime() })
    expect(alert.body).toContain('about 2 night feeds, longest stretch ~5h')
    expect(briefingAlert('Maya', '07:30', undefined, new Date(2026, 9, 22, 6, 0).getTime()).at).toBe(new Date(2026, 9, 22, 7, 30).getTime())
  })

  it('schedules the night briefing at the chosen evening time with today totals', () => {
    const now = new Date(2026, 9, 22, 16, 0).getTime()
    const summary = {
      sleepMinutes: 180,
      daySleepMinutes: 180,
      nightSleepMinutes: 0,
      naps: 2,
      feeds: 5,
      feedMl: 0,
      bottleMl: 0,
      nursingCount: 0,
      changes: 4,
      wet: 4,
      dirty: 0,
      tummyMinutes: 0,
      pumpMl: 0,
    }
    const alert = nightBriefingAlert('Maya', '19:30', summary, { nights: 3, nightFeeds: 2, longestStretchMin: 300 }, now)
    expect(alert).toMatchObject({
      id: NIGHT_BRIEFING_ID,
      at: new Date(2026, 9, 22, 19, 30).getTime(),
      kind: 'night-briefing',
      title: 'Maya: evening summary',
    })
    expect(alert.body).toContain('2 naps')
    expect(alert.body).toContain('5 feeds')
    expect(nightBriefingAlert('Maya', '19:30', undefined, undefined, new Date(2026, 9, 22, 20, 0).getTime()).at).toBe(
      new Date(2026, 9, 23, 19, 30).getTime(),
    )
  })
})

describe('sleepCheckAlert', () => {
  const H = 3_600_000
  const nap = new Date('2026-10-22T13:00:00').getTime()
  const night = new Date('2026-10-22T20:00:00').getTime()

  it('checks a nap after twice the usual nap, kept between 2 and 4 hours', () => {
    expect(sleepCheckAlert('Maya', nap, 60, nap + 10 * 60_000, DEFAULT_SCHEDULE)?.at).toBe(nap + 2 * H)
    expect(sleepCheckAlert('Maya', nap, 90, nap + 10 * 60_000, DEFAULT_SCHEDULE)?.at).toBe(nap + 3 * H)
    expect(sleepCheckAlert('Maya', nap, 180, nap + 10 * 60_000, DEFAULT_SCHEDULE)?.at).toBe(nap + 4 * H)
    expect(sleepCheckAlert('Maya', nap, undefined, nap + 10 * 60_000, DEFAULT_SCHEDULE)?.at).toBe(nap + 3 * H)
  })

  it('waits 12 hours for a night and respects custom nightStart', () => {
    expect(sleepCheckAlert('Maya', night, 60, night + H, DEFAULT_SCHEDULE)?.at).toBe(night + 12 * H)
    const late: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 21 * 60 }
    expect(sleepCheckAlert('Maya', night, 60, night + H, late)?.at).toBe(night + 2 * H)
  })

  it('says what to do and has nothing to schedule once the time has passed', () => {
    expect(sleepCheckAlert('Maya', nap, 60, nap + 10 * 60_000, DEFAULT_SCHEDULE)).toMatchObject({ id: SLEEP_CHECK_ID, title: 'Maya: still asleep?' })
    expect(sleepCheckAlert('Maya', nap, 60, nap + 5 * H, DEFAULT_SCHEDULE)).toBeUndefined()
  })

  it('is part of the smart alerts while asleep and can be switched off', () => {
    const events: BabyEvent[] = [{ id: 's', kind: 'sleep', phase: 'start', at: nap, loggedBy: 'a' }]
    expect(smartAlerts('Maya', events, nap + 10 * 60_000, DEFAULT_SCHEDULE).map((a) => a.id)).toContain(SLEEP_CHECK_ID)
    expect(smartAlerts('Maya', events, nap + 10 * 60_000, DEFAULT_SCHEDULE, (f) => f !== 'alertSleepCheck').map((a) => a.id)).not.toContain(SLEEP_CHECK_ID)
    expect(smartAlerts('Maya', [], nap, DEFAULT_SCHEDULE).map((a) => a.id)).not.toContain(SLEEP_CHECK_ID)
  })
})

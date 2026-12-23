import { describe, expect, it } from 'vitest'
import type { Appointment } from '../domain/appointments'
import { evaluateAppointmentAnnounce, evaluateInsightsAnnounce, shouldFetchInsights } from './backgroundGates'

const proposed = (id: string): Appointment => ({ id, title: '4 month checkup', status: 'proposed', startsAt: 1_000_000 })

describe('backgroundGates', () => {
  it('waits for alert settings before fetching AI insights', () => {
    const base = {
      loaded: false,
      busy: false,
      enabled: true,
      online: true,
      hasBirth: true,
      signature: 'sig-1',
      lastSignature: undefined,
      lastRun: undefined,
      now: 1_000_000,
    }
    expect(shouldFetchInsights(base)).toBe(false)
    expect(shouldFetchInsights({ ...base, loaded: true, enabled: false })).toBe(false)
    expect(shouldFetchInsights({ ...base, loaded: true, busy: true })).toBe(false)
    expect(shouldFetchInsights({ ...base, loaded: true })).toBe(true)
  })

  it('waits for settings and cached appointments before announcing new proposals', () => {
    const unloaded = evaluateAppointmentAnnounce({
      loaded: false,
      seen: new Set(),
      list: [proposed('a1')],
      announce: true,
      reminders: true,
      access: 'granted',
      baby: 'Maya',
    })
    expect(unloaded).toBeUndefined()

    const loaded = evaluateAppointmentAnnounce({
      loaded: true,
      seen: new Set(['old']),
      list: [proposed('old'), proposed('a1')],
      announce: true,
      reminders: true,
      access: 'granted',
      baby: 'Maya',
    })
    expect(loaded?.notification?.title).toContain('appointment')
    expect(loaded?.nextSeen.has('a1')).toBe(true)
  })

  it('records a proposal that is not a health visit as seen without announcing it', () => {
    const base = { loaded: true, seen: new Set(['old']), announce: true, reminders: true, access: 'granted' as const, baby: 'Maya' }
    const hidden = { ...proposed('vet'), health: false }
    const quiet = evaluateAppointmentAnnounce({ ...base, list: [hidden] })
    expect(quiet?.notification).toBeUndefined()
    expect(quiet?.nextSeen).toEqual(new Set(['vet']))

    const mixed = evaluateAppointmentAnnounce({ ...base, list: [hidden, proposed('a1')] })
    const alone = evaluateAppointmentAnnounce({ ...base, list: [proposed('a1')] })
    expect(mixed?.notification).toEqual(alone?.notification)
    expect(mixed?.nextSeen).toEqual(new Set(['vet', 'a1']))
  })

  it('announces new insights only when reminders, permission, and alertInsights are enabled', () => {
    const cards = [{ topic: 'sleep' as const, title: 'Sleep note', body: 'Body', sources: [{ org: 'CDC', title: 'About Sleep', url: 'https://www.cdc.gov/sleep/about/index.html' }] }]
    expect(evaluateInsightsAnnounce({ cards, reminders: false, access: 'granted', featureOn: true, baby: 'Maya' })).toBeUndefined()
    expect(evaluateInsightsAnnounce({ cards, reminders: true, access: 'denied', featureOn: true, baby: 'Maya' })).toBeUndefined()
    expect(evaluateInsightsAnnounce({ cards, reminders: true, access: 'granted', featureOn: false, baby: 'Maya' })).toBeUndefined()
    expect(evaluateInsightsAnnounce({ cards, reminders: true, access: 'granted', featureOn: true, baby: 'Maya' })?.title).toContain('Maya')
  })
})

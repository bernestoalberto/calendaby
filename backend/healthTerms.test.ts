import { DatabaseSync } from 'node:sqlite'
import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { runAgent } from '../agent/agent.js'
import type { Appointment } from '../src/domain/appointments.js'
import { createApp } from './app.js'
import { listCalendarEvents } from './calendar.js'
import { openDb } from './db.js'
import { flagAppointments, flagCalendarEvents } from './healthTerms.js'

const START = Date.parse('2026-11-03T09:00:00-05:00')
const PLACE = 'Sunshine Pediatrics'
const SHARED_MEMORY_DB = 'file:health-terms-test?mode=memory&cache=shared'

// The second path cannot be opened, which exercises the in-memory fallback.
const DATABASES = [
  ['SQLite', ':memory:'],
  ['memory', '/no-such-folder/calendaby.db'],
]

const event = (title: string, location?: string) => ({ id: 'e1', title, startsAt: START, endsAt: START + 1, allDay: false, location })
const visit = (title: string, extra: Partial<Appointment> = {}): Appointment => ({ id: 'gmail:a', title, status: 'proposed', ...extra })

describe.each(DATABASES)('health terms (%s)', (_name, path) => {
  const terms = openDb(path).listHealthTerms()
  const eventHealth = (title: string, location?: string) => flagCalendarEvents(terms, [event(title, location)])[0].health
  const visitHealth = (title: string, extra?: Partial<Appointment>) => flagAppointments(terms, [visit(title, extra)])[0].health

  it.each([
    ['Pediatrics'],
    ['2 month shots'],
    ['Vaccines'],
    ['Check-up'],
    ['check up'],
    ['Anatomy scan'],
    ['Urgent care'],
    ['OB/GYN'],
    ['PT session'],
    ['Maya PT'],
    ['Labs'],
    ['Dr. Lee'],
    ['Your order is ready for pharmacy pickup'],
    ['Pediatrician, bring receipt'],
    ['3pm urgent care'],
    ['Maya 2mo', PLACE],
    ['2 month well check'],
    ['Wellness check'],
    ['6 month physical'],
    ['Physical exam'],
    ['Surgery'],
    ['Pre-op'],
    ['MRI'],
    ['CT scan'],
    ['Dermatology'],
    ['Cardiology'],
    ['Allergy testing'],
    ['Chiropractor'],
    ['Orthodontics'],
    ['Speech therapies'],
    ['OT eval'],
    ['Paediatrician'],
    ['Nurse visit'],
    ['Appointment with Dr. Vet'],
    ['Dr Vet'],  ])('a calendar event "%s" is a health visit', (title, location?: string) => {
    expect(eventHealth(title, location)).toBe(true)
  })

  it.each([
    ['Team standup'],
    ['Apt viewing'],
    ['Buy 2 pt milk'],
    ['Call 3pm PT'],
    ['3 PM PT'],
    ['3:00 PT'],
    ['Maya party', '123 Oak Dr'],
    ['Vet: dog vaccine'],
    ['Vet appointment'],
    ['Dr. Vet, then vet with the dog'],
    ['Dog vaccine', '12 Oak Dr Vet Clinic'],
    ['Pharmacy 20% off'],
  ])('a calendar event "%s" is not a health visit', (title, location?: string) => {
    expect(eventHealth(title, location)).toBe(false)
  })

  it('a Gmail appointment counts unless a term excludes it', () => {
    expect(visitHealth('Visit with Lee')).toBe(true)
    expect(visitHealth('Cat scan')).toBe(true)
    expect(visitHealth('Veterinary clinic visit')).toBe(false)
    expect(visitHealth('Appointment with Dr. Vet')).toBe(true)
    expect(visitHealth('Visit', { provider: 'Dr. Vets' })).toBe(true)
    expect(visitHealth('Vet appointment')).toBe(false)
    expect(visitHealth('20% off')).toBe(false)
    expect(visitHealth('Visit', { provider: 'Oak Veterinary' })).toBe(false)
    expect(visitHealth('Visit', { location: 'Oak Vets' })).toBe(false)
  })

  it('an appointment the parent confirmed always counts', () => {
    expect(visitHealth('Veterinary clinic visit', { status: 'confirmed' })).toBe(true)
  })

  it('treats a term as plain text, not a pattern', () => {
    const plain = [{ term: 'a.c+', kind: 'include' as const, notAfterNumber: false, skipLocation: false }]
    expect(flagCalendarEvents(plain, [event('a.c+ visit'), event('abcc visit')]).map((e) => e.health)).toEqual([true, false])
  })
})

it('reseeding keeps a changed row', () => {
  const raw = new DatabaseSync(SHARED_MEMORY_DB)
  openDb(SHARED_MEMORY_DB)
  raw.exec("update health_term set kind = 'exclude' where term = 'dentist'")
  const terms = openDb(SHARED_MEMORY_DB).listHealthTerms()
  expect(terms.find((t) => t.term === 'dentist')?.kind).toBe('exclude')
  raw.close()
})

describe('calendar output', () => {
  const calendar = () => Promise.resolve([event('Maya 2mo', PLACE), event('Team standup', 'Room 4')])

  it('reads the location from Google, for matching', async () => {
    const item = { id: 'e1', summary: 'Maya 2mo', location: PLACE, start: { dateTime: '2026-11-03T09:00:00-05:00' }, end: { dateTime: '2026-11-03T10:00:00-05:00' } }
    const google: typeof fetch = () => Promise.resolve(Response.json({ items: [item] }))
    expect((await listCalendarEvents('t', 0, 1, google))[0].location).toBe(PLACE)
  })

  it('the route sends the flag and never the location', async () => {
    const app = createApp(openDb(':memory:'), { verify: () => Promise.resolve('user_1'), calendar })
    const res = await app.request('/listCalendar', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ from: 0, to: 1 }) })
    const shared = { id: 'e1', startsAt: START, endsAt: START + 1, allDay: false }
    expect(await res.json()).toStrictEqual([
      { ...shared, title: 'Maya 2mo', health: true },
      { ...shared, title: 'Team standup', health: false },
    ])
  })

  it('the assistant gets every event with the flag and never the location', async () => {
    const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
    const model = new MockLanguageModelV4({
      doGenerate: [
        { content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'listCalendar', input: '{"days":7}' }], finishReason: { unified: 'tool-calls', raw: 'tool-calls' }, usage, warnings: [] },
        { content: [{ type: 'text', text: 'ok' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] },
      ],
    })
    const google = { userId: 'user_1', searchMail: () => Promise.resolve([]), calendar }
    await runAgent({ mode: 'chat', prompt: 'What is on?', now: '2026-11-01T09:00:00-05:00' }, openDb(':memory:'), model, google)
    const seen = JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))
    expect(seen).toMatch(/"title":"Maya 2mo"[^}]*"health":true/)
    expect(seen).toMatch(/"title":"Team standup"[^}]*"health":false/)
    expect(seen).not.toContain('location')
    expect(seen).not.toContain(PLACE)
  })
})

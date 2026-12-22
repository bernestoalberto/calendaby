import { describe, expect, it } from 'vitest'
import { buildHandoff, handoffText } from '../agents/handoff'
import { BackupPayloadSchema } from './backup'
import { BabyEvent } from './events'
import { forAgent, isVisitNote } from './visitNotes'

const NOW = new Date('2026-12-10T12:00:00Z')
const SECRET = 'Doctor said the rash is eczema, use the cream twice a day'
const LONG = 'x'.repeat(20_000)
const visit = {
  id: 'v1',
  kind: 'note',
  at: NOW.getTime() - 60_000,
  loggedBy: 'dad',
  note: SECRET,
  visit: { appointmentId: 'appt-1', title: '2-month checkup' },
} as const
const plain = { id: 'n1', kind: 'note', at: NOW.getTime() - 120_000, loggedBy: 'mom', note: 'fussy after bath' } as const

describe('visit notes', () => {
  it('parses a visit note, an old note without visit, and a long note', () => {
    expect(BabyEvent.parse(visit)).toEqual(visit)
    expect(BabyEvent.parse(plain)).toEqual(plain)
    expect(BabyEvent.parse({ ...visit, note: LONG }).note).toHaveLength(LONG.length)
    expect(BabyEvent.parse({ ...visit, visit: {} })).toEqual({ ...visit, visit: {} })
  })

  it('keeps visit through a backup round trip', () => {
    const parsed = BackupPayloadSchema.shape.events.parse(JSON.parse(JSON.stringify([visit])))
    expect(parsed[0]).toEqual(visit)
  })

  it('tells visit notes apart', () => {
    expect(isVisitNote(visit)).toBe(true)
    expect(isVisitNote(plain)).toBe(false)
  })

  it('keeps visit note text out of what goes to the assistant', () => {
    const vaccine = { id: 'x', kind: 'vaccine', at: 1, loggedBy: 'mom', vaccineId: 'dtap', label: 'DTaP', lot: 'L1' } as const
    const sent = forAgent([visit, plain, vaccine])
    expect(JSON.stringify(sent)).not.toContain(SECRET)
    expect(JSON.stringify(sent)).not.toContain('L1')
    expect(sent.map((e) => e.id)).toEqual(['n1', 'x'])
  })

  it('shows only the visit title in the handoff', () => {
    const text = handoffText(buildHandoff([visit, plain], NOW))
    expect(text).not.toContain(SECRET)
    expect(text).toContain('Visit note: 2-month checkup')
    expect(text).toContain('Note: fussy after bath')
  })
})

describe('forAgent and note photos', () => {
  it('sends the words of a note with a photo and nothing about the photo', () => {
    const note = { id: 'n1', kind: 'note', at: 1, loggedBy: 'mom', note: 'Rash on the arm', photo: 'a'.repeat(32) } as const
    const [sent] = forAgent([note])
    expect(sent).toEqual({ id: 'n1', kind: 'note', at: 1, loggedBy: 'mom', note: 'Rash on the arm' })
    expect(JSON.stringify(sent)).not.toContain('photo')
  })
})

import { describe, expect, it } from 'vitest'
import { googleTools } from '../agent/google.js'
import type { Appointment } from '../src/domain/appointments.js'
import { createApp } from './app.js'
import { openDb } from './db.js'

const USER = 'user_1'
const NOW = Date.parse('2026-10-22T16:10:00-04:00')
const rows: Appointment[] = [
  { id: 'gmail:old', title: 'Old row', status: 'review' },
  { id: 'gmail:baby', title: 'Baby visit', status: 'review', who: 'baby' },
  { id: 'gmail:mom', title: 'Private visit', status: 'review', who: 'caregiver' },
  { id: 'gmail:odd', title: 'Unclear visit', status: 'review', who: 'unknown' },
]
const ALL_IDS = rows.map((r) => r.id).sort()
const BABY_IDS = ['gmail:baby', 'gmail:old']
const idsOf = (list: readonly Appointment[]) => list.map((a) => a.id).sort()

// The second path cannot be opened, which exercises the in-memory fallback.
describe.each([
  ['SQLite', ':memory:'],
  ['memory', '/no-such-folder/calendaby.db'],
])('who may see which appointments (%s)', (_name, path) => {
  function setup() {
    const db = openDb(path)
    db.putAppointments(USER, rows)
    const app = createApp(db, { verify: () => Promise.resolve(USER) })
    const list = async (query: string) => {
      const res = await app.request(`/listAppointments${query}`, { method: 'POST', headers: { authorization: 'Bearer t' }, body: '{}' })
      return (await res.json()) as Appointment[]
    }
    return { db, list }
  }

  it('gives an app that does not ask only the baby rows', async () => {
    const { list } = setup()
    expect(idsOf(await list(''))).toEqual(BABY_IDS)
    expect(idsOf(await list('?everyone=0'))).toEqual(BABY_IDS)
  })

  it('gives every row with who to an app that asks', async () => {
    const all = await setup().list('?everyone=1')
    expect(idsOf(all)).toEqual(ALL_IDS)
    expect(all.find((a) => a.id === 'gmail:mom')?.who).toBe('caregiver')
  })

  it('gives the assistant every row with who', async () => {
    const { db } = setup()
    const google = { userId: USER, searchMail: () => Promise.resolve([]), calendar: () => Promise.resolve([]) }
    const { listAppointments } = googleTools(google, db, NOW)
    const seen = (await listAppointments.execute?.({}, { toolCallId: 't', messages: [], context: {} })) as Appointment[]
    expect(idsOf(seen)).toEqual(ALL_IDS)
    expect(seen.find((a) => a.id === 'gmail:odd')?.who).toBe('unknown')
  })
})

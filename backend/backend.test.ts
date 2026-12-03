import { describe, expect, it } from 'vitest'
import { createApp } from './app'
import { openDb } from './db'
import { operations, userOperations } from './operations'

const feed = { id: 'a', loggedBy: 'dad', kind: 'feed' as const, method: 'bottle' as const, amountMl: 120, at: 1_000 }

function post(app: ReturnType<typeof createApp>, operationId: string, body: unknown) {
  return app.request(`/${operationId}`, { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify(body) })
}

describe('backend', () => {
  it('stores events once and lists them from a time', () => {
    const db = openDb(':memory:')
    expect(operations.recordEvents.run(db, { events: [feed] })).toEqual({ stored: 1 })
    expect(operations.recordEvents.run(db, { events: [feed] })).toEqual({ stored: 0 })
    expect(operations.listEvents.run(db, { since: 500 })).toEqual([feed])
    expect(operations.listEvents.run(db, { since: 2_000 })).toEqual([])
  })

  it('does not serve the unowned events over HTTP', async () => {
    const app = createApp(openDb(':memory:'), { verify: async () => 'user_1' })
    for (const route of Object.keys(operations)) expect((await post(app, route, {})).status).toBe(404)
  })

  it('rejects missing and unknown inputs', async () => {
    const app = createApp(openDb(':memory:'), { verify: async () => 'user_1' })
    expect((await post(app, 'setAppointmentStatus', {})).status).toBe(400)
    expect((await post(app, 'listAppointments', { extra: true })).status).toBe(400)
  })

  it('describes every operation in one line', () => {
    for (const op of Object.values({ ...operations, ...userOperations })) expect(op.description).toMatch(/^[^\n]+\.$/)
  })

  it('seeds and lists red flags from the backend database', () => {
    const db = openDb(':memory:')
    const flags = db.listRedFlags()
    expect(flags).toHaveLength(10)
    expect(flags[0]).toMatchObject({ id: 'breathing', urgency: 'emergency' })
  })
})

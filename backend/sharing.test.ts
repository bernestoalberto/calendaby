import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BabyEvent } from '../src/domain/events.js'
import { FEEDBACK_DAILY_LIMIT } from '../src/domain/feedback.js'
import { inOrder } from '../src/domain/inOrder.js'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { createFeedbackNotifier } from './feedbackEmail.js'
import type { FeedbackNotifier } from './feedbackEmail.model.js'
import { PAID_ROUTES } from './entitlement.js'
import { openShared } from './household.js'

const users: Record<string, string> = { tok_mom: 'user_mom', tok_dad: 'user_dad', tok_gran: 'user_gran' }
const verify = async (token: string) => users[token] ?? null

const feed = (id: string, at: number, extra: Partial<BabyEvent> = {}): BabyEvent =>
  ({ id, at, loggedBy: 'Mom', kind: 'feed', method: 'bottle', amountMl: 120, ...extra }) as BabyEvent

/** What is left of the day's feedback allowance after one message. */
const REST_OF_ALLOWANCE = Array.from({ length: FEEDBACK_DAILY_LIMIT - 1 }, (_, i) => i)

let app: ReturnType<typeof createApp>

beforeEach(async () => {
  const store = await openShared({ url: ':memory:' })
  app = createApp(openDb(':memory:'), { verify, shared: async () => store })
})

async function call<T = Record<string, unknown>>(who: string | undefined, op: string, body: unknown = {}) {
  const res = await app.request(`/${op}`, {
    method: 'POST',
    headers: who ? { authorization: `Bearer ${who}` } : {},
    body: JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as T }
}

const pull = (who: string, since = 0) =>
  call<{ changes: { event: BabyEvent; deleted: boolean }[]; seq: number; more: boolean }>(who, 'pullChanges', { since })

async function join(owner: string, joiner: string, name: string) {
  const { body } = await call<{ code: string }>(owner, 'createInvite')
  return call(joiner, 'joinHousehold', { code: body.code, name })
}

describe('sendFeedback', () => {
  it('needs a sign-in, a title and a message', async () => {
    expect((await call(undefined, 'sendFeedback', { title: 'a', body: 'b' })).status).toBe(401)
    expect((await call('tok_mom', 'sendFeedback', { title: '', body: 'b' })).status).toBe(400)
    expect((await call('tok_mom', 'sendFeedback', { title: 'a', body: 'b', extra: 1 })).status).toBe(400)
  })

  it('saves a message without creating a household, and answers 429 after the daily allowance', async () => {
    expect((await call('tok_mom', 'sendFeedback', { title: 'Idea', body: 'More naps' })).body).toEqual({ ok: true })
    await inOrder(REST_OF_ALLOWANCE, () => call('tok_mom', 'sendFeedback', { title: 'Idea', body: 'More' }))
    expect((await call('tok_mom', 'sendFeedback', { title: 'Idea', body: 'More' })).status).toBe(429)
    expect((await call('tok_mom', 'householdInfo')).body).toMatchObject({ members: [{ you: true }] })
  })
})

describe('sendFeedback email', () => {
  const idea = { title: 'Idea', body: 'More naps' }

  async function useNotifier(notifyFeedback: FeedbackNotifier) {
    const store = await openShared({ url: ':memory:' })
    app = createApp(openDb(':memory:'), { verify, shared: async () => store, notifyFeedback })
    return store
  }

  it('notifies once for a saved message, and never for a refused one', async () => {
    const notify = vi.fn<FeedbackNotifier>()
    await useNotifier(notify)
    expect((await call(undefined, 'sendFeedback', idea)).status).toBe(401)
    expect((await call('tok_mom', 'sendFeedback', { title: '', body: 'b' })).status).toBe(400)
    expect(notify).not.toHaveBeenCalled()
    expect((await call('tok_mom', 'sendFeedback', idea)).status).toBe(200)
    expect(notify.mock.calls).toEqual([[{ userId: 'user_mom', ...idea }]])
    await inOrder(REST_OF_ALLOWANCE, () => call('tok_mom', 'sendFeedback', idea))
    expect((await call('tok_mom', 'sendFeedback', idea)).status).toBe(429)
    expect(notify).toHaveBeenCalledTimes(FEEDBACK_DAILY_LIMIT)
  })

  it('does not notify when the message could not be saved', async () => {
    const notify = vi.fn<FeedbackNotifier>()
    const store = await useNotifier(notify)
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(store, 'addFeedback').mockRejectedValue(new Error('down'))
    expect((await call('tok_mom', 'sendFeedback', idea)).status).toBe(502)
    expect(notify).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  it('still answers ok when the notifier throws', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await useNotifier(() => {
      throw new Error(`${idea.title}: ${idea.body}`)
    })
    expect(await call('tok_mom', 'sendFeedback', idea)).toEqual({ status: 200, body: { ok: true } })
    const text = logged.mock.calls.flat().map(String).join(' ')
    expect(text).toContain('feedback notifier failed')
    expect(text).not.toContain(idea.title)
    expect(text).not.toContain(idea.body)
    logged.mockRestore()
  })

  it('does not wait for the email', async () => {
    const send = vi.fn<typeof fetch>(() => new Promise<Response>(() => undefined))
    await useNotifier(
      createFeedbackNotifier({
        env: { RESEND_API_KEY: 're_test_key', FEEDBACK_EMAIL_TO: 'owner@example.com' },
        fetch: send,
        defer: () => undefined,
      }),
    )
    expect(await call('tok_mom', 'sendFeedback', idea)).toEqual({ status: 200, body: { ok: true } })
    expect(send).toHaveBeenCalledTimes(1)
  })
})

describe('household routes', () => {
  it('needs a sign-in for every route', async () => {
    for (const op of ['householdInfo', 'createInvite', 'pullChanges', 'deleteMyData']) {
      expect((await call(undefined, op, op === 'pullChanges' ? { since: 0 } : {})).status).toBe(401)
    }
  })

  it('answers 503 when the shared database is not configured', async () => {
    const closed = createApp(openDb(':memory:'), {
      verify,
      shared: async () => {
        throw new Error('no database')
      },
    })
    const res = await closed.request('/householdInfo', { method: 'POST', headers: { authorization: 'Bearer tok_mom' }, body: '{}' })
    expect(res.status).toBe(503)
  })

  it('stores the valid events of a push and names the rejected ones instead of failing the batch', async () => {
    const res = await call<{ stored: number; rejected: string[] }>('tok_mom', 'pushChanges?partial=1', {
      events: [feed('ok1', 10), { id: 'x', kind: 'rocket' }],
      deleted: [],
    })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ stored: 1, rejected: ['x'] })
    expect((await pull('tok_mom')).body.changes.map((c) => c.event.id)).toEqual(['ok1'])
  })

  it('fails the whole push with 400 for an app that has not opted in to partial acceptance', async () => {
    const res = await call('tok_mom', 'pushChanges', { events: [feed('ok1', 10), { id: 'x', kind: 'rocket' }], deleted: [] })
    expect(res.status).toBe(400)
    expect((await pull('tok_mom')).body.changes).toEqual([])
  })

  it('rejects input it does not know', async () => {
    expect((await call('tok_mom', 'pushChanges', { events: [], deleted: [], householdId: 'other' })).status).toBe(400)
    expect((await call('tok_mom', 'pullChanges', { since: -1 })).status).toBe(400)
    expect((await call('tok_mom', 'syncSettings', { changes: [], keys: [''] })).status).toBe(400)
    expect((await call('tok_mom', 'syncSettings', { changes: [], keys: ['a'.repeat(41)] })).status).toBe(400)
    expect((await call('tok_mom', 'syncSettings', { changes: [], keys: Array.from({ length: 51 }, (_, i) => `k${i}`) })).status).toBe(400)
    expect((await call('tok_mom', 'syncSettings', { changes: [], keys: ['baby'], extra: 1 })).status).toBe(400)
  })

  it('shows a new user a household of one', async () => {
    const { body } = await call<{ role: string; members: { name: string; you: boolean }[] }>('tok_mom', 'householdInfo', { name: 'Mom' })
    expect(body.role).toBe('owner')
    expect(body.members).toMatchObject([{ name: 'Mom', you: true }])
  })
})

describe('syncChildren route', () => {
  type ChildRows = { household: string; fields: { childId: string; field: string; value: string }[] }

  it('shares extra baby profiles with the household and not with others', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    await call('tok_mom', 'syncChildren', { changes: [{ childId: 'kid-2', field: 'name', value: 'Noa' }] })
    const dad = await call<ChildRows>('tok_dad', 'syncChildren', { changes: [{ childId: 'kid-2', field: 'state', value: 'hidden' }] })
    expect(dad.status).toBe(200)
    expect(dad.body.fields).toEqual([
      { childId: 'kid-2', field: 'name', value: 'Noa' },
      { childId: 'kid-2', field: 'state', value: 'hidden' },
    ])
    expect((await call<ChildRows>('tok_gran', 'syncChildren', { changes: [] })).body.fields).toEqual([])
  })

  it('ignores changes made for another household id', async () => {
    const res = await call<ChildRows>('tok_mom', 'syncChildren', {
      household: 'other-household',
      changes: [{ childId: 'kid-2', field: 'name', value: 'Noa' }],
    })
    expect(res.body.fields).toEqual([])
  })

  it('refuses the first baby, unknown fields and oversized batches', async () => {
    expect((await call('tok_mom', 'syncChildren', { changes: [{ childId: 'default', field: 'name', value: 'Ava' }] })).status).toBe(400)
    expect((await call('tok_mom', 'syncChildren', { changes: [{ childId: 'kid-2', field: 'colour', value: 'x' }] })).status).toBe(400)
    const tooMany = Array.from({ length: 101 }, (_, i) => ({ childId: `kid-${i % 9}`, field: 'name', value: `K${i}` }))
    expect((await call('tok_mom', 'syncChildren', { changes: tooMany })).status).toBe(400)
  })

  it('is a paid route', () => {
    expect(PAID_ROUTES).toContain('/syncChildren')
  })

  it('refuses more photos in one request than there are extra babies', async () => {
    const photos = Array.from({ length: 10 }, (_, i) => ({ childId: `kid-${i}`, field: 'photo', value: 'data:image/jpeg;base64,AAAA' }))
    expect((await call('tok_mom', 'syncChildren', { changes: photos })).status).toBe(400)
  })

  it('leaves older clients that never call it unaffected', async () => {
    expect((await call('tok_mom', 'syncChildren', { changes: [{ childId: 'kid-2', field: 'name', value: 'Noa' }] })).status).toBe(200)
    const settings = await call<{ settings: unknown[] }>('tok_mom', 'syncSettings', { changes: [] })
    expect(settings.status).toBe(200)
    expect(settings.body.settings).toEqual([])
  })
})

describe('two accounts in one household', () => {
  it('lets Dad join with Mom\'s code and then see the same log both ways', async () => {
    await call('tok_mom', 'householdInfo', { name: 'Mom' })
    expect((await join('tok_mom', 'tok_dad', 'Dad')).status).toBe(200)
    const info = await call<{ members: { name: string }[] }>('tok_dad', 'householdInfo')
    expect(info.body.members.map((m) => m.name)).toEqual(['Mom', 'Dad'])

    await call('tok_mom', 'pushChanges', { events: [feed('f1', 10)], deleted: [] })
    expect((await pull('tok_dad')).body.changes.map((c) => c.event.id)).toEqual(['f1'])

    await call('tok_dad', 'pushChanges', { events: [feed('f2', 20, { loggedBy: 'Dad' })], deleted: [] })
    const mom = await pull('tok_mom')
    expect(mom.body.changes.map((c) => [c.event.id, c.event.loggedBy])).toEqual([['f1', 'Mom'], ['f2', 'Dad']])
  })

  it('carries an edit and a delete to the other phone', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    await call('tok_mom', 'pushChanges', { events: [feed('f1', 10), feed('f2', 20)], deleted: [] })
    const first = await pull('tok_dad')
    await call('tok_dad', 'pushChanges', { events: [feed('f1', 10, { amountMl: 200 })], deleted: ['f2'] })
    const next = await pull('tok_mom', first.body.seq)
    expect(next.body.changes.map((c) => [c.event.id, c.deleted])).toEqual([['f1', false], ['f2', true]])
    expect(next.body.changes.find((c) => c.event.id === 'f1')?.event).toMatchObject({ amountMl: 200 })
  })

  it('keeps an uninvited account out', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    await call('tok_mom', 'pushChanges', { events: [feed('f1', 10)], deleted: [] })
    expect((await pull('tok_gran')).body.changes).toEqual([])
  })

  it('refuses a wrong code and only lets the owner invite or remove', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    const wrong = await call('tok_gran', 'joinHousehold', { code: 'AAA-AAA', name: 'Gran' })
    expect(wrong.status).toBe(400)
    expect((await call('tok_dad', 'createInvite')).status).toBe(403)
    expect((await call('tok_dad', 'removeMember', { userId: 'user_mom' })).status).toBe(403)
  })

  it('cuts Dad off when Mom removes him but keeps the logs', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    await call('tok_mom', 'pushChanges', { events: [feed('f1', 10)], deleted: [] })
    expect((await call('tok_mom', 'removeMember', { userId: 'user_dad' })).body).toEqual({ removed: true })
    // Dad's next call starts a household of his own, empty.
    expect((await pull('tok_dad')).body.changes).toEqual([])
    expect((await pull('tok_mom')).body.changes.map((c) => c.event.id)).toEqual(['f1'])
  })

  it('lets a member leave', async () => {
    await join('tok_mom', 'tok_dad', 'Dad')
    expect((await call('tok_dad', 'leaveHousehold')).body).toEqual({ left: true })
    const info = await call<{ members: unknown[] }>('tok_mom', 'householdInfo')
    expect(info.body.members).toHaveLength(1)
  })

  it('deletes what Mom logged alone, and leaves the family log to Dad when they share one', async () => {
    await call('tok_mom', 'pushChanges', { events: [feed('e1', 10)], deleted: [] })
    expect((await call('tok_mom', 'deleteMyData')).body).toEqual({ deleted: true })
    expect((await pull('tok_mom')).body.changes).toEqual([])

    await call('tok_mom', 'pushChanges', { events: [feed('e2', 20)], deleted: [] })
    await join('tok_mom', 'tok_dad', 'Dad')
    await call('tok_mom', 'deleteMyData')
    expect((await pull('tok_dad')).body.changes.map((c) => c.event.id)).toEqual(['e2'])
    const info = await call<{ role: string; members: unknown[] }>('tok_dad', 'householdInfo')
    expect(info.body).toMatchObject({ role: 'owner', members: [{ userId: 'user_dad' }] })
  })

  it('shows whose household a code belongs to', async () => {
    await call('tok_mom', 'householdInfo', { name: 'Mom' })
    const { body } = await call<{ code: string }>('tok_mom', 'createInvite')
    expect((await call('tok_dad', 'previewInvite', { code: body.code })).body).toEqual({ ownerName: 'Mom' })
  })
})

import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createClient } from '@libsql/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BabyEvent } from '../src/domain/events.js'
import { DEFAULT_CHILD_ID } from '../src/domain/children.js'
import { MAX_HOUSEHOLD_CHILDREN } from '../src/domain/childSync.js'
import type { ChildFieldChange } from '../src/domain/childSync.model.js'
import { FEEDBACK_DAILY_LIMIT } from '../src/domain/feedback.js'
import { openShared, type SharedStore } from './household.js'

const feed = (id: string, at: number, extra: Partial<BabyEvent> = {}): BabyEvent =>
  ({ id, at, loggedBy: 'Dad', kind: 'feed', method: 'bottle', amountMl: 120, ...extra }) as BabyEvent

let clock = 1_000
let store: SharedStore
let A: string
let B: string

beforeEach(async () => {
  clock = 1_000
  store = await openShared({ url: ':memory:', now: () => clock++ })
  A = await store.ensureHousehold('user_a')
  B = await store.ensureHousehold('user_b')
})

describe('feedback', () => {
  it('keeps messages for the owner, newest first, and stops a sender at the daily allowance', async () => {
    for (let i = 0; i < FEEDBACK_DAILY_LIMIT; i++) expect(await store.addFeedback('user_a', { title: `t${i}`, body: 'b' })).toBe('saved')
    expect(await store.addFeedback('user_a', { title: 'one more', body: 'b' })).toBe('too_many')
    expect(await store.addFeedback('user_b', { title: 'mine', body: 'hello' })).toBe('saved')
    const all = await store.listFeedback(50)
    expect(all).toHaveLength(FEEDBACK_DAILY_LIMIT + 1)
    expect(all[0]).toMatchObject({ userId: 'user_b', title: 'mine', body: 'hello' })
    expect(await store.listFeedback(2)).toHaveLength(2)
  })

  it('allows more once a day has passed, and erases a user\'s messages with their data', async () => {
    for (let i = 0; i < FEEDBACK_DAILY_LIMIT; i++) await store.addFeedback('user_a', { title: 't', body: 'b' })
    clock += 24 * 3_600_000
    expect(await store.addFeedback('user_a', { title: 'again', body: 'b' })).toBe('saved')
    await store.forget('user_a')
    expect((await store.listFeedback(50)).filter((f) => f.userId === 'user_a')).toEqual([])
  })
})

const ids = async (household: string, since = 0) => (await store.changesSince(household, since)).changes.map((c) => c.event.id)

describe('shared events', () => {
  it('starts empty for a household that has never uploaded', async () => {
    expect(await store.changesSince(A, 0)).toEqual({ changes: [], seq: 0, more: false, skipped: 0 })
  })

  it('never shows one household the events of another', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    await store.putEvents(B, [feed('e2', 20)])
    expect(await ids(A)).toEqual(['e1'])
    expect(await ids(B)).toEqual(['e2'])
  })

  it('does not let one household overwrite or delete an id that another household uses', async () => {
    await store.putEvents(A, [feed('same', 10, { amountMl: 100 })])
    await store.putEvents(B, [feed('same', 10, { amountMl: 300 })])
    await store.deleteEvents(B, ['same'])
    const [mine] = (await store.changesSince(A, 0)).changes
    expect(mine.deleted).toBe(false)
    expect(mine.event).toMatchObject({ amountMl: 100 })
  })

  it('numbers changes so a phone can ask for what it has not seen', async () => {
    await store.putEvents(A, [feed('e1', 10), feed('e2', 20)])
    const first = await store.changesSince(A, 0)
    expect(first.changes).toHaveLength(2)
    await store.putEvents(A, [feed('e3', 30)])
    const next = await store.changesSince(A, first.seq)
    expect(next.changes.map((c) => c.event.id)).toEqual(['e3'])
    expect((await store.changesSince(A, next.seq)).changes).toEqual([])
  })

  it('hands out changes in pages and says when there are more', async () => {
    await store.putEvents(A, [feed('e1', 10), feed('e2', 20), feed('e3', 30)])
    const page = await store.changesSince(A, 0, 2)
    expect(page.changes.map((c) => c.event.id)).toEqual(['e1', 'e2'])
    expect(page.more).toBe(true)
    const rest = await store.changesSince(A, page.seq, 2)
    expect(rest.changes.map((c) => c.event.id)).toEqual(['e3'])
    expect(rest.more).toBe(false)
  })

  it('stores an event once when two phones upload it', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    await store.putEvents(A, [feed('e1', 10)])
    expect(await ids(A)).toEqual(['e1'])
  })

  it('updates an edited event and reports it as a new change', async () => {
    await store.putEvents(A, [feed('e1', 10, { amountMl: 100 })])
    const { seq } = await store.changesSince(A, 0)
    await store.putEvents(A, [feed('e1', 10, { amountMl: 150 })])
    const next = await store.changesSince(A, seq)
    expect(next.changes).toHaveLength(1)
    expect(next.changes[0].event).toMatchObject({ amountMl: 150 })
  })

  it('keeps a deleted event as a tombstone so the other phone learns about it', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    const { seq } = await store.changesSince(A, 0)
    expect(await store.deleteEvents(A, ['e1'])).toBe(1)
    const next = await store.changesSince(A, seq)
    expect(next.changes.map((c) => [c.event.id, c.deleted])).toEqual([['e1', true]])
    expect(await store.deleteEvents(A, ['missing'])).toBe(0)
  })

  it('does not bring a deleted event back when the other phone uploads it late', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    await store.deleteEvents(A, ['e1'])
    await store.putEvents(A, [feed('e1', 10, { amountMl: 200 })])
    const [only] = (await store.changesSince(A, 0)).changes
    expect(only.deleted).toBe(true)
  })

  it('skips a corrupt stored row, reports it and still moves the cursor past it', async () => {
    const url = `file:${join(tmpdir(), `household-${randomUUID()}.db`)}`
    const fileStore = await openShared({ url, now: () => clock++ })
    const H = await fileStore.ensureHousehold('user_c')
    await fileStore.putEvents(H, [feed('e1', 10), feed('e2', 20), feed('e3', 30)])
    const raw = createClient({ url })
    await raw.execute({ sql: "UPDATE event SET body = '{\"kind\":\"rocket\"}' WHERE id IN ('e1', 'e2')", args: [] })

    const firstPage = await fileStore.changesSince(H, 0, 2)
    expect(firstPage).toMatchObject({ changes: [], skipped: 2, more: true })
    expect(firstPage.seq).toBeGreaterThan(0)
    const rest = await fileStore.changesSince(H, firstPage.seq, 2)
    expect(rest.changes.map((c) => c.event.id)).toEqual(['e3'])
    expect(rest).toMatchObject({ skipped: 0, more: false })
    raw.close()
  })

  it('rejects an event that is not valid instead of storing anything from that batch', async () => {
    await expect(store.putEvents(A, [feed('ok', 10), { id: 'x', at: 1, kind: 'feed' } as unknown as BabyEvent])).rejects.toThrow()
    expect(await ids(A)).toEqual([])
  })
})

describe('households and invites', () => {
  it('gives each user one household and returns the same one every time', async () => {
    expect(await store.ensureHousehold('user_a')).toBe(A)
    expect(await store.householdOf('user_a')).toBe(A)
    expect(await store.householdOf('nobody')).toBeUndefined()
    expect(A).not.toBe(B)
  })

  it('lets a second parent join with a code and then share the same events', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    const { code } = await store.createInvite(A, 'user_a')
    expect(code).toMatch(/^[A-Z2-9]{3}-[A-Z2-9]{3}$/)
    expect(await store.redeemInvite('user_b', code, 'Mom')).toBe(A)
    expect(await store.householdOf('user_b')).toBe(A)
    expect((await store.members(A)).map((m) => [m.name, m.role])).toEqual([
      ['Parent', 'owner'],
      ['Mom', 'member'],
    ])
    expect(await ids(await store.ensureHousehold('user_b'))).toEqual(['e1'])
  })

  it('shows whose household a code belongs to without using it', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    expect(await store.previewInvite('user_b', code)).toEqual({ ownerName: 'Parent' })
    expect(await store.householdOf('user_b')).toBe(B)
    await expect(store.redeemInvite('user_b', code)).resolves.toBe(A)
  })

  it('accepts the code in lower case and without the dash', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    await expect(store.redeemInvite('user_b', code.replace('-', '').toLowerCase())).resolves.toBe(A)
  })

  it('works only once', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', code)
    const c = await store.ensureHousehold('user_c')
    await expect(store.redeemInvite('user_c', code)).rejects.toMatchObject({ problem: 'invalid' })
    expect(await store.householdOf('user_c')).toBe(c)
  })

  it('stops working after 48 hours', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    clock += 48 * 3_600_000 + 1
    await expect(store.redeemInvite('user_b', code)).rejects.toMatchObject({ problem: 'invalid' })
  })

  it('locks out guessing after five wrong codes', async () => {
    for (let i = 0; i < 5; i++) await expect(store.redeemInvite('user_b', 'AAA-AAA')).rejects.toMatchObject({ problem: 'invalid' })
    const { code } = await store.createInvite(A, 'user_a')
    await expect(store.redeemInvite('user_b', code)).rejects.toMatchObject({ problem: 'too_many_attempts' })
    clock += 11 * 60_000
    await expect(store.redeemInvite('user_b', code)).resolves.toBe(A)
  })

  it('only lets the owner invite or remove', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', code)
    await expect(store.createInvite(A, 'user_b')).rejects.toThrow()
    await expect(store.removeMember(A, 'user_b', 'user_a')).rejects.toThrow()
    await expect(store.removeMember(A, 'user_a', 'user_a')).rejects.toMatchObject({ problem: 'owner_leaving' })
  })

  it('removes a member from access but keeps the logs', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    const { code } = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', code)
    expect(await store.removeMember(A, 'user_a', 'user_b')).toBe(true)
    expect(await store.householdOf('user_b')).toBeUndefined()
    expect(await store.removeMember(A, 'user_a', 'user_b')).toBe(false)
    expect(await ids(A)).toEqual(['e1'])
  })

  it('lets a member leave but not the owner while others remain', async () => {
    const { code } = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', code)
    await expect(store.leave('user_a')).rejects.toMatchObject({ problem: 'owner_leaving' })
    await store.leave('user_b')
    expect(await store.householdOf('user_b')).toBeUndefined()
  })

  it('writes the reason a code was refused to the server log, never the code itself', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const refused = () => warn.mock.calls.at(-1)

    await expect(store.previewInvite('user_b', 'ZZZ-ZZZ')).rejects.toMatchObject({ problem: 'invalid' })
    expect(refused()).toEqual(['invite refused', { reason: 'no such code', user: 'user_b' }])

    const used = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', used.code)
    await expect(store.previewInvite('user_c', used.code)).rejects.toMatchObject({ problem: 'invalid' })
    expect(refused()).toEqual(['invite refused', { reason: 'already used', user: 'user_c' }])

    const old = await store.createInvite(A, 'user_a')
    clock += 49 * 3_600_000
    await expect(store.previewInvite('user_c', old.code)).rejects.toMatchObject({ problem: 'invalid' })
    expect(refused()).toEqual(['invite refused', { reason: 'expired', user: 'user_c' }])

    expect(JSON.stringify(warn.mock.calls)).not.toContain(used.code)
    expect(JSON.stringify(warn.mock.calls)).not.toContain(old.code)
    warn.mockRestore()
  })

  it('moves someone who already shares a household with others when they accept a code', async () => {
    const first = await store.createInvite(A, 'user_a')
    await store.redeemInvite('user_b', first.code)
    const C = await store.ensureHousehold('user_c')
    const other = await store.createInvite(C, 'user_c')
    await store.redeemInvite('user_b', other.code, 'Bea')
    expect(await store.householdOf('user_b')).toBe(C)
    expect((await store.members(C)).map((m) => [m.userId, m.role])).toEqual([['user_c', 'owner'], ['user_b', 'member']])
    expect((await store.members(A)).map((m) => [m.userId, m.role])).toEqual([['user_a', 'owner']])
  })

  it('hands the old family to its longest-standing member when its owner moves away', async () => {
    for (const user of ['user_b', 'user_d']) await store.redeemInvite(user, (await store.createInvite(A, 'user_a')).code)
    const C = await store.ensureHousehold('user_c')
    await store.redeemInvite('user_a', (await store.createInvite(C, 'user_c')).code)
    expect(await store.householdOf('user_a')).toBe(C)
    expect((await store.members(A)).map((m) => [m.userId, m.role])).toEqual([['user_b', 'owner'], ['user_d', 'member']])
  })
})

describe('deleting my data', () => {
  it('erases a household that has no one else in it, with its log and settings', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    await store.syncSettings(A, [{ key: 'baby', value: 'Ava', onlyIfMissing: false }])
    await store.forget('user_a')
    expect(await store.householdOf('user_a')).toBeUndefined()
    expect(await ids(A)).toEqual([])
    expect(await store.syncSettings(A, [])).toEqual([])
    expect(await store.ensureHousehold('user_a')).not.toBe(A)
  })

  it('leaves the family log with the others and hands over ownership', async () => {
    await store.putEvents(A, [feed('e1', 10)])
    await store.redeemInvite('user_b', (await store.createInvite(A, 'user_a')).code)
    await store.forget('user_a')
    expect(await store.householdOf('user_a')).toBeUndefined()
    expect(await ids(A)).toEqual(['e1'])
    expect((await store.members(A)).map((m) => [m.userId, m.role])).toEqual([['user_b', 'owner']])
  })

  it('does nothing to anyone else when the user has no household', async () => {
    await store.putEvents(B, [feed('e2', 20)])
    await store.forget('user_nobody')
    expect(await ids(B)).toEqual(['e2'])
  })
})

describe('shared baby profiles', () => {
  const change = (childId: string, field: string, value: string, onlyIfMissing = false) =>
    ({ childId, field, value, onlyIfMissing }) as ChildFieldChange
  const fieldOf = (rows: { childId: string; field: string; value: string }[], childId: string, field: string) =>
    rows.find((r) => r.childId === childId && r.field === field)?.value

  it('merges per field so two phones editing different fields both keep their edit', async () => {
    await store.syncChildren(A, [change('kid-2', 'name', 'Noa'), change('kid-2', 'birth', '2026-05-01')])
    const rows = await store.syncChildren(A, [change('kid-2', 'sex', 'girl')])
    expect(rows).toEqual([
      { childId: 'kid-2', field: 'birth', value: '2026-05-01' },
      { childId: 'kid-2', field: 'name', value: 'Noa' },
      { childId: 'kid-2', field: 'sex', value: 'girl' },
    ])
  })

  it('keeps a hidden state when the other phone later edits the name', async () => {
    await store.syncChildren(A, [change('kid-2', 'name', 'Noa'), change('kid-2', 'state', 'active')])
    await store.syncChildren(A, [change('kid-2', 'state', 'hidden')])
    const rows = await store.syncChildren(A, [change('kid-2', 'name', 'Noah')])
    expect(fieldOf(rows, 'kid-2', 'state')).toBe('hidden')
    expect(fieldOf(rows, 'kid-2', 'name')).toBe('Noah')
  })

  it('never overwrites with onlyIfMissing', async () => {
    await store.syncChildren(A, [change('kid-2', 'name', 'Noa')])
    const rows = await store.syncChildren(A, [change('kid-2', 'name', 'Other', true), change('kid-2', 'tummyGoal', '45', true)])
    expect(fieldOf(rows, 'kid-2', 'name')).toBe('Noa')
    expect(fieldOf(rows, 'kid-2', 'tummyGoal')).toBe('45')
  })

  it('refuses the first baby and invalid values', async () => {
    await expect(store.syncChildren(A, [change(DEFAULT_CHILD_ID, 'name', 'Ava')])).rejects.toThrow()
    await expect(store.syncChildren(A, [change('kid-2', 'name', '   ')])).rejects.toThrow()
    await expect(store.syncChildren(A, [change('kid-2', 'sex', 'other')])).rejects.toThrow()
    await expect(store.syncChildren(A, [change('kid-2', 'state', 'gone')])).rejects.toThrow()
    await expect(store.syncChildren(A, [change('kid-2', 'photo', 'data:image/png;base64,abc')])).rejects.toThrow()
    expect(await store.syncChildren(A, [])).toEqual([])
  })

  it('caps how many extra babies a household keeps', async () => {
    const many = Array.from({ length: MAX_HOUSEHOLD_CHILDREN + 1 }, (_, i) => change(`kid-${i}`, 'name', `Kid ${i}`))
    const rows = await store.syncChildren(A, many)
    expect(new Set(rows.map((r) => r.childId)).size).toBe(MAX_HOUSEHOLD_CHILDREN)
  })

  const fillActive = (count: number) => Array.from({ length: count }, (_, i) => change(`kid-${i}`, 'name', `Kid ${i}`))
  const PHOTO = 'data:image/jpeg;base64,AAAA'

  it('does not count hidden babies against the cap', async () => {
    await store.syncChildren(A, fillActive(MAX_HOUSEHOLD_CHILDREN))
    await store.syncChildren(A, [change('kid-0', 'state', 'hidden')])
    const rows = await store.syncChildren(A, [change('kid-new', 'name', 'New')])
    expect(fieldOf(rows, 'kid-new', 'name')).toBe('New')
  })

  it('refuses to re-activate a hidden baby when the active cap is full, and keeps a known baby editable', async () => {
    await store.syncChildren(A, fillActive(MAX_HOUSEHOLD_CHILDREN))
    await store.syncChildren(A, [change('kid-0', 'state', 'hidden')])
    await store.syncChildren(A, [change('kid-new', 'name', 'New')])
    const rows = await store.syncChildren(A, [change('kid-0', 'state', 'active'), change('kid-1', 'name', 'Renamed')])
    expect(fieldOf(rows, 'kid-0', 'state')).toBe('hidden')
    expect(fieldOf(rows, 'kid-1', 'name')).toBe('Renamed')
  })

  it('accepts a new baby only when its batch carries a name', async () => {
    const rows = await store.syncChildren(A, [change('kid-2', 'sex', 'girl')])
    expect(rows).toEqual([])
  })

  it('stores the trimmed name and refuses a bad birth date or clock', async () => {
    const rows = await store.syncChildren(A, [change('kid-2', 'name', '  Noa  ')])
    expect(fieldOf(rows, 'kid-2', 'name')).toBe('Noa')
    await expect(store.syncChildren(A, [change('kid-2', 'birth', 'yesterday')])).rejects.toThrow()
    await expect(store.syncChildren(A, [change('kid-2', 'dayStart', '25:00')])).rejects.toThrow()
  })

  it('clears the photo of a hidden baby', async () => {
    await store.syncChildren(A, [change('kid-2', 'name', 'Noa'), change('kid-2', 'photo', PHOTO)])
    const rows = await store.syncChildren(A, [change('kid-2', 'state', 'hidden'), change('kid-2', 'photo', PHOTO)])
    expect(fieldOf(rows, 'kid-2', 'photo')).toBeUndefined()
  })

  it('keeps households apart and removes the rows when the household is forgotten', async () => {
    await store.syncChildren(A, [change('kid-2', 'name', 'Noa')])
    expect(await store.syncChildren(B, [])).toEqual([])
    await store.forget('user_a')
    expect(await store.syncChildren(A, [])).toEqual([])
  })
})

describe('shared settings', () => {
  const set = (key: 'baby' | 'birth' | 'tummyGoal', value: string, onlyIfMissing = false) => ({ key, value, onlyIfMissing })

  it('starts empty and keeps each household separate', async () => {
    expect(await store.syncSettings(A, [])).toEqual([])
    await store.syncSettings(A, [set('baby', 'Lily')])
    await store.syncSettings(B, [set('baby', 'Max')])
    expect(await store.syncSettings(A, [])).toEqual([{ key: 'baby', value: 'Lily' }])
    expect(await store.syncSettings(B, [])).toEqual([{ key: 'baby', value: 'Max' }])
  })

  it('lets the later write win', async () => {
    await store.syncSettings(A, [set('tummyGoal', '30')])
    expect(await store.syncSettings(A, [set('tummyGoal', '45')])).toEqual([{ key: 'tummyGoal', value: '45' }])
  })

  it('lets a phone that just joined fill gaps without overriding the family', async () => {
    await store.syncSettings(A, [set('baby', 'Lily')])
    const result = await store.syncSettings(A, [set('baby', 'Other', true), set('birth', '2026-06-20', true)])
    expect(result).toEqual([
      { key: 'baby', value: 'Lily' },
      { key: 'birth', value: '2026-06-20' },
    ])
  })

  it('refuses values that are not valid for the setting', async () => {
    await expect(store.syncSettings(A, [set('birth', 'yesterday')])).rejects.toThrow()
    await expect(store.syncSettings(A, [set('tummyGoal', '-5')])).rejects.toThrow()
    await expect(store.syncSettings(A, [set('baby', '   ')])).rejects.toThrow()
    expect(await store.syncSettings(A, [])).toEqual([])
  })
})

describe('shared lists', () => {
  const KEY = 'list.meds' as const
  const edit = (base: string[], value: string[], onlyIfMissing = false) => ({
    key: KEY,
    base: JSON.stringify(base),
    value: JSON.stringify(value),
    onlyIfMissing,
  })
  const meds = async () => JSON.parse((await store.syncSettings(A, [])).find((s) => s.key === KEY)?.value ?? 'null') as string[] | null

  it('merges both sync orders to the same items', async () => {
    await store.syncSettings(A, [edit([], ['Tylenol'])])
    await store.syncSettings(A, [edit(['Tylenol'], ['Tylenol', 'Gas drops'])])
    await store.syncSettings(A, [edit(['Tylenol'], ['Tylenol', 'Vitamin D'])])
    expect(await meds()).toEqual(['Tylenol', 'Gas drops', 'Vitamin D'])
  })

  it('keeps an offline removal made before the other phone merged', async () => {
    await store.syncSettings(A, [edit([], ['Tylenol', 'Ibuprofen'])])
    await store.syncSettings(A, [edit(['Tylenol', 'Ibuprofen'], ['Tylenol', 'Ibuprofen', 'Gas drops'])])
    await store.syncSettings(A, [edit(['Tylenol', 'Ibuprofen'], ['Tylenol'])])
    expect(await meds()).toEqual(['Tylenol', 'Gas drops'])
  })

  it('is unchanged by a replayed request and ignores onlyIfMissing', async () => {
    await store.syncSettings(A, [edit([], ['Tylenol'])])
    await store.syncSettings(A, [edit(['Tylenol'], ['Tylenol', 'Gas drops'], true)])
    await store.syncSettings(A, [edit(['Tylenol'], ['Tylenol', 'Gas drops'], true)])
    expect(await meds()).toEqual(['Tylenol', 'Gas drops'])
  })

  it('loses no edit when writers run at the same time', async () => {
    await Promise.all(['A1', 'B2', 'C3', 'D4'].map((m) => store.syncSettings(A, [edit([], [m])])))
    expect((await meds())?.toSorted()).toEqual(['A1', 'B2', 'C3', 'D4'])
  })

  it('leaves a list unchanged and leaves it out of the reply when the merge passes the limit', async () => {
    const full = Array.from({ length: 100 }, (_, i) => `m${i}`)
    await store.syncSettings(A, [edit([], full)])
    const reply = await store.syncSettings(A, [edit([], ['extra'])])
    expect(reply.find((s) => s.key === KEY)).toBeUndefined()
    expect(await meds()).toEqual(full)
  })

  it('refuses a list change without a base', async () => {
    await expect(store.syncSettings(A, [{ key: KEY, value: '[]', onlyIfMissing: false }])).rejects.toThrow()
  })
})


describe('opening the shared store', () => {
  it('survives two server instances setting up the same new database at once', async () => {
    const url = `file:${join(tmpdir(), `calendaby-race-${randomUUID()}.db`)}`
    const opened = await Promise.allSettled([openShared({ url }), openShared({ url }), openShared({ url })])
    expect(opened.map((o) => o.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled'])
  })
})

describe('recentEvents', () => {
  it('returns the household entries from a moment on, oldest first, without deleted ones or other households', async () => {
    await store.putEvents(A, [feed('late', 300), feed('old', 100), feed('gone', 250), feed('early', 200)])
    await store.putEvents(B, [feed('theirs', 300)])
    await store.deleteEvents(A, ['gone'])
    expect((await store.recentEvents(A, 200)).map((e) => e.id)).toEqual(['early', 'late'])
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import { openShared, type SharedStore } from './household.js'
import { NO_HOUSEHOLD_REPLY, NOTHING_REPLY, NOTHING_TO_UNDO_REPLY, UNDO_WINDOW_MS, voiceLog, voiceUndo } from './voice.js'

// 3:30 PM in New York (UTC-5 in December).
const NOW = new Date('2026-12-22T20:30:00Z')
const AT_3PM_NEW_YORK = Date.parse('2026-12-22T20:00:00Z')

let store: SharedStore
let household: string
let ids: number

const nextId = () => `v${++ids}`
const say = (text: string, userId = 'dad') => voiceLog(store, { userId, text, now: NOW, source: 'gemini' }, nextId)
const setting = (key: 'timeZone' | 'unit', value: string) => store.syncSettings(household, [{ key, value, onlyIfMissing: false }])

beforeEach(async () => {
  ids = 0
  store = await openShared({ url: ':memory:' })
  household = await store.ensureHousehold('dad', 'Ernesto')
  await setting('timeZone', 'America/New_York')
})

describe('voiceLog', () => {
  it('stores a spoken time in the household time zone, under the parent and the assistant', async () => {
    await setting('unit', 'oz')
    const result = await say('fed 4 oz at 3')
    expect(result.stored).toEqual([expect.objectContaining({ kind: 'feed', at: AT_3PM_NEW_YORK, loggedBy: 'Ernesto via Gemini' })])
    expect(result.reply).toBe('Logged a 4 ounce bottle at 3:00 PM.')
    expect((await store.changesSince(household, 0)).changes.map((c) => c.event.id)).toEqual(['v1'])
  })

  it('reads times in UTC when no phone has shared a time zone yet', async () => {
    const other = await store.ensureHousehold('mum', 'Ana')
    const result = await say('fed 4 oz at 3', 'mum')
    expect(result.stored[0]?.at).toBe(Date.parse('2026-12-22T15:00:00Z'))
    expect((await store.changesSince(other, 0)).changes).toHaveLength(1)
  })

  it('does not store the same entry twice', async () => {
    await say('wet diaper')
    const again = await say('wet diaper')
    expect(again.stored).toEqual([])
    expect(again.repeated).toHaveLength(1)
    expect(again.reply).toBe('Already logged: a wet diaper at 3:30 PM.')
    expect((await store.changesSince(household, 0)).changes).toHaveLength(1)
  })

  it('stores what it understood and names what it did not', async () => {
    const result = await say('dirty diaper, the green one')
    expect(result.stored.map((e) => e.kind)).toEqual(['diaper'])
    expect(result.unsure).toEqual(['the green one'])
    expect(result.reply).toBe('Logged a dirty diaper at 3:30 PM. I didn\'t understand "the green one". Open Calendaby to add it.')
  })

  it('asks for something to log when nothing parsed', async () => {
    expect((await say('hello')).reply).toMatch(/^I didn't understand "hello"/)
    expect((await say('')).reply).toBe(NOTHING_REPLY)
  })

  it('stores nothing for a user without a household', async () => {
    const result = await say('wet diaper', 'stranger')
    expect(result).toEqual({ stored: [], repeated: [], unsure: [], reply: NO_HOUSEHOLD_REPLY })
  })
})

describe('voiceUndo', () => {
  const undo = (userId = 'dad', now = NOW) => voiceUndo(store, { userId, now, source: 'gemini' })

  it('removes the newest entry this parent logged by voice, for every phone', async () => {
    await say('wet diaper, fed 4 oz')
    const result = await undo()
    expect(result.removed?.kind).toBe('feed')
    expect(result.reply).toBe('Removed a 118 milliliter bottle at 3:30 PM.')
    const changes = (await store.changesSince(household, 0)).changes
    expect(changes.filter((c) => c.deleted).map((c) => c.event.kind)).toEqual(['feed'])
  })

  it('leaves entries from the app, the other parent and older voice entries alone', async () => {
    await store.redeemInvite('mum', (await store.createInvite(household, 'dad')).code, 'Ana')
    await store.putEvents(household, [{ id: 'app', kind: 'diaper', contents: 'wet', at: NOW.getTime(), loggedBy: 'Ernesto' }])
    await say('dirty diaper', 'mum')
    expect((await undo()).reply).toBe(NOTHING_TO_UNDO_REPLY)
    await say('fed 4 oz')
    expect((await undo('dad', new Date(NOW.getTime() + UNDO_WINDOW_MS + 1))).reply).toBe(NOTHING_TO_UNDO_REPLY)
  })

  it('answers a user without a household', async () => {
    expect(await undo('stranger')).toEqual({ reply: NO_HOUSEHOLD_REPLY })
  })
})

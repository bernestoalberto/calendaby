import { beforeEach, describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../src/db/node-driver.test-util'
import { type Call, syncOnce } from '../src/domain/sync'
import { SqliteEventStore } from '../src/domain/store'
import { DEFAULT_NIGHT_SLEEP_CONFIG, NIGHT_SLEEP_NOTE, planNightSleep } from '../src/domain/nightSleep'
import { DEFAULT_CHILD_ID, eventsForChild } from '../src/domain/children'
import { DEFAULT_SCHEDULE } from '../src/domain/schedule'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { openShared } from './household.js'

const users: Record<string, string> = { tok_mom: 'user_mom', tok_dad: 'user_dad', tok_gran: 'user_gran' }
const verify = async (token: string) => users[token] ?? null

let app: ReturnType<typeof createApp>
let online = true

beforeEach(async () => {
  online = true
  const shared = await openShared({ url: ':memory:' })
  app = createApp(openDb(':memory:'), { verify, shared: async () => shared })
})

/** A phone's way to call the server as one signed-in user, through the real routes. */
function callAs(token: string): Call {
  return async (op, body) => {
    if (!online) throw new Error('offline')
    const res = await app.request(`/${op}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) throw new Error(json.error ?? `Server returned ${res.status}`)
    return json
  }
}

const phone = () => SqliteEventStore.open(new NodeSqlDriver())
const feed = (at: number, amountMl = 120) => ({ kind: 'feed', at, method: 'bottle', amountMl }) as const
const ids = (s: SqliteEventStore) => s.list().map((e) => e.id).sort()

async function join(ownerCall: Call, joinerCall: Call, name: string) {
  await ownerCall('householdInfo', { name: 'Mom' })
  const { code } = (await ownerCall('createInvite', {})) as { code: string }
  await joinerCall('joinHousehold', { code, name })
}

/** A phone upgraded from before lists were shared: its own buttons, no offer made yet. */
async function upgradedPhone(sql: string): Promise<SqliteEventStore> {
  const driver = new NodeSqlDriver()
  await SqliteEventStore.open(driver)
  driver.db.exec(`DELETE FROM shared_setting; DELETE FROM settings WHERE key = 'sharedChoicesOffered'; ${sql}`)
  return SqliteEventStore.open(driver)
}

describe('shared lists through the real server', () => {
  for (const momFirst of [true, false]) {
    it(`combines both customized lists into the union (${momFirst ? 'mom' : 'dad'} syncs first)`, async () => {
      const mom = await phone()
      const dad = await phone()
      await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
      await syncOnce(mom, callAs('tok_mom'))
      await syncOnce(dad, callAs('tok_dad'))
      await mom.addOption('meds', 'Saline')
      await dad.addOption('meds', 'Probiotic')
      const order: [SqliteEventStore, string][] = momFirst ? [[mom, 'tok_mom'], [dad, 'tok_dad']] : [[dad, 'tok_dad'], [mom, 'tok_mom']]
      for (const [p, t] of [...order, ...order]) await syncOnce(p, callAs(t))
      for (const p of [mom, dad]) expect(p.options('meds')).toEqual(expect.arrayContaining(['Saline', 'Probiotic', 'Vitamin D']))
      expect(mom.options('meds')).toEqual(dad.options('meds'))
    })
  }

  it('sends the offered values on a first-ever sync with no events', async () => {
    const mom = await upgradedPhone("UPDATE settings SET value = 'ml' WHERE key = 'unit'; DELETE FROM option_list WHERE list = 'meds' AND value = 'Tylenol'")
    await syncOnce(mom, callAs('tok_mom'))
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await syncOnce(dad, callAs('tok_dad'))
    expect(await dad.getSetting('unit')).toBe('ml')
    expect(dad.options('meds')).not.toContain('Tylenol')
  })

  it('a default phone offers nothing and takes the household values', async () => {
    const mom = await upgradedPhone("UPDATE settings SET value = 'ml' WHERE key = 'unit'")
    await syncOnce(mom, callAs('tok_mom'))
    const dad = await upgradedPhone('SELECT 1')
    expect((await dad.pendingSettings()).changes).toEqual([])
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(await dad.getSetting('unit')).toBe('ml')
    expect(await mom.getSetting('unit')).toBe('ml')
  })

  it('a co-parent with their own household keeps and combines their buttons on joining', async () => {
    const mom = await phone()
    const dad = await phone()
    await mom.addOption('meds', 'Saline')
    await dad.addOption('meds', 'Probiotic')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    for (const [p, t] of [[dad, 'tok_dad'], [mom, 'tok_mom'], [dad, 'tok_dad'], [mom, 'tok_mom']] as const) await syncOnce(p, callAs(t))
    for (const p of [mom, dad]) expect(p.options('meds')).toEqual(expect.arrayContaining(['Saline', 'Probiotic']))
  })
})

describe('two phones, two accounts, one household', () => {
  it('shows a log on the other phone and carries it back', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    await mom.append(feed(1_000_000), 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list()).toHaveLength(1)
    expect(dad.list()[0]).toMatchObject({ loggedBy: 'Mom', amountMl: 120 })

    await dad.append({ kind: 'diaper', at: 2_000_000, contents: 'wet' }, 'Dad')
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(ids(mom)).toEqual(ids(dad))
    expect(mom.list()).toHaveLength(2)
  })

  it('holds changes made offline and sends them when the phone is back', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    online = false
    await dad.append(feed(3_000_000), 'Dad')
    await expect(syncOnce(dad, callAs('tok_dad'))).rejects.toThrow('offline')
    expect((await dad.pending(200)).sent).toHaveLength(1)

    online = true
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(mom.list()).toHaveLength(1)
    expect((await dad.pending(200)).sent).toEqual([])
  })

  it('carries an edit and a delete, and ends with identical phones', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    const keep = await mom.append(feed(1_000_000), 'Mom')
    const drop = await mom.append({ kind: 'note', at: 5_000_000, note: 'oops' }, 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))

    await dad.update(keep.id, feed(1_000_000, 200))
    await dad.remove(drop.id)
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))

    expect(mom.list()).toEqual(dad.list())
    expect(mom.list()).toHaveLength(1)
    expect(mom.list()[0]).toMatchObject({ id: keep.id, amountMl: 200 })
  })

  it('merges what each parent logged alone before joining', async () => {
    const mom = await phone()
    const dad = await phone()
    await mom.append(feed(1_000_000), 'Mom')
    await dad.append(feed(9_000_000), 'Dad')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(mom.list()).toHaveLength(1)

    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(mom.list()).toHaveLength(2)
    expect(ids(mom)).toEqual(ids(dad))
  })

  it('shows the owner under the name they set later, not the placeholder the household started with', async () => {
    const mom = callAs('tok_mom')
    await mom('householdInfo', { name: 'Parent' })
    const after = (await mom('householdInfo', { name: 'Ernesto' })) as { members: { name: string }[] }
    expect(after.members.map((m) => m.name)).toEqual(['Ernesto'])
    const unnamed = (await mom('householdInfo', {})) as { members: { name: string }[] }
    expect(unnamed.members[0].name).toBe('Ernesto')
  })

  it('shows a short family id that matches for members and differs between families', async () => {
    const mom = callAs('tok_mom')
    await join(mom, callAs('tok_dad'), 'Dad')
    const idOf = async (call: Call) => ((await call('householdInfo', {})) as { familyId: string }).familyId
    expect(await idOf(mom)).toMatch(/^[0-9a-f]{6}$/)
    expect(await idOf(callAs('tok_dad'))).toBe(await idOf(mom))
    expect(await idOf(callAs('tok_gran'))).not.toBe(await idOf(mom))
  })

  it('makes whoever joins with a code a member under the owner, who alone can invite', async () => {
    const mom = callAs('tok_mom')
    const dad = callAs('tok_dad')
    await join(mom, dad, 'Dad')
    type Info = { role: string; members: { name: string; role: string; you: boolean }[] }
    const seenByDad = (await dad('householdInfo', {})) as Info
    expect(seenByDad.role).toBe('member')
    expect(seenByDad.members.map((m) => [m.name, m.role])).toEqual([['Mom', 'owner'], ['Dad', 'member']])
    await expect(dad('createInvite', {})).rejects.toThrow('Only the owner can invite')
    await expect(dad('removeMember', { userId: 'user_mom' })).rejects.toThrow('Only the owner can remove')
    expect(((await mom('householdInfo', {})) as Info).role).toBe('owner')
  })

  it('shows the new family\'s whole log to someone who moves from a family that has other people', async () => {
    const mom = await phone()
    const dad = await phone()
    const gran = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await mom.append(feed(1_000_000), 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    await gran.append(feed(5_000_000), 'Gran')
    await gran.append({ kind: 'note', at: 6_000_000, note: 'bath' }, 'Gran')
    await syncOnce(gran, callAs('tok_gran'))

    const { code } = (await callAs('tok_gran')('createInvite', {})) as { code: string }
    await callAs('tok_dad')('joinHousehold', { code, name: 'Dad' })
    await syncOnce(dad, callAs('tok_dad'))

    expect(dad.list().map((e) => e.at)).toEqual(expect.arrayContaining([5_000_000, 6_000_000]))
    await syncOnce(gran, callAs('tok_gran'))
    await gran.append(feed(7_000_000), 'Gran')
    await syncOnce(gran, callAs('tok_gran'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list().map((e) => e.at)).toContain(7_000_000)
    // Mom logged this in the family Dad left; it must not follow him into Gran's.
    expect(gran.list().map((e) => e.at)).not.toContain(1_000_000)
  })

  it('accepts a code however a phone or messaging app rewrote it', async () => {
    const mom = callAs('tok_mom')
    await mom('householdInfo', { name: 'Mom' })
    const { code } = (await mom('createInvite', {})) as { code: string }
    const [a, b] = code.split('-')
    for (const typed of [`${a}–${b}`, `${a}—${b}`, `${a} ${b}`, `${a}${b}`.toLowerCase(), ` ${a}‑${b}\n`]) {
      expect(await callAs('tok_dad')('previewInvite', { code: typed })).toEqual({ ownerName: 'Mom' })
    }
  })

  it('keeps an uninvited account out', async () => {
    const mom = await phone()
    const gran = await phone()
    await mom.append(feed(1_000_000), 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(gran, callAs('tok_gran'))
    expect(gran.list()).toEqual([])
  })

  it('stops receiving after being removed, while the logs stay for the owner', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await mom.append(feed(1_000_000), 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))

    await callAs('tok_mom')('removeMember', { userId: 'user_dad' })
    await mom.append(feed(2_000_000), 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    // Mom's entries belong to the family Dad was removed from, so they leave his phone; what he logged himself stays.
    expect(dad.list()).toEqual([])
    expect(mom.list()).toHaveLength(2)
  })

  it('carries the visit link on a note to the other phone, and through an edit', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    const visit = { appointmentId: 'appt-1', title: 'Checkup' }
    const saved = await mom.append({ kind: 'note', at: 1_000_000, note: 'all good', visit }, 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list()[0]).toMatchObject({ kind: 'note', visit })

    await dad.update(saved.id, { kind: 'note', at: 1_000_000, note: 'all good, next in 2 months', visit })
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(mom.list()[0]).toMatchObject({ note: 'all good, next in 2 months', visit })
  })

  it('pulls a long history in pages', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    for (let i = 0; i < 30; i++) await mom.append({ kind: 'note', at: 1_000_000 + i * 600_000, note: `n${i}` }, 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list()).toHaveLength(30)
  })

  it('shares the baby name, birth date and tummy goal, and takes the family values on joining', async () => {
    const mom = await phone()
    const dad = await phone()
    await mom.setSetting('baby', 'Lily')
    await mom.setSetting('birth', '2026-06-20')
    await dad.setSetting('baby', 'Baby')
    await dad.setSetting('unit', 'ml')
    await syncOnce(mom, callAs('tok_mom'))

    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    const first = await syncOnce(dad, callAs('tok_dad'))
    expect(first.settingsChanged).toBe(true)
    expect(await dad.getSetting('baby')).toBe('Lily')
    expect(await dad.getSetting('birth')).toBe('2026-06-20')
    expect(await dad.getSetting('unit')).toBe('ml')

    await dad.setSetting('tummyGoal', '45')
    await syncOnce(dad, callAs('tok_dad'))
    const second = await syncOnce(mom, callAs('tok_mom'))
    expect(second.settingsChanged).toBe(true)
    expect(await mom.getSetting('tummyGoal')).toBe('45')
    // unit is shared now: dad's value filled the family's gap, so mom takes it.
    expect(await mom.getSetting('unit')).toBe('ml')
    expect((await syncOnce(mom, callAs('tok_mom'))).settingsChanged).toBe(false)
  })

  it('carries a measurement, a milestone answer and the baby sex to the other parent', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    await mom.append({ kind: 'measure', at: 5_000_000, weightG: 6200, lengthMm: 620, headMm: 410 }, 'Mom')
    await mom.append({ kind: 'milestone', at: 5_100_000, milestoneId: '6-movement-1', state: 'yes', text: 'Rolls from tummy to back' }, 'Mom')
    await mom.setSetting('babySex', 'girl')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))

    expect(dad.list()).toMatchObject([
      { kind: 'measure', weightG: 6200, lengthMm: 620, headMm: 410, loggedBy: 'Mom' },
      { kind: 'milestone', milestoneId: '6-movement-1', state: 'yes' },
    ])
    expect(await dad.getSetting('babySex')).toBe('girl')

    await dad.append({ kind: 'milestone', at: 6_000_000, milestoneId: '6-movement-1', state: 'not_yet', text: 'Rolls from tummy to back' }, 'Dad')
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(mom.list().filter((e) => e.kind === 'milestone')).toHaveLength(2)
  })

  it('carries a vaccination, with its dose, place and lot, to the other parent and back after an edit', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    const given = await mom.append({ kind: 'vaccine', at: 5_000_000, vaccineId: 'dtap', label: 'DTaP', dose: 1, place: 'Dr Lee', lot: 'AB1234' }, 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list()).toMatchObject([{ kind: 'vaccine', vaccineId: 'dtap', label: 'DTaP', dose: 1, place: 'Dr Lee', lot: 'AB1234', loggedBy: 'Mom' }])

    await mom.update(given.id, { kind: 'vaccine', at: 5_000_000, vaccineId: 'dtap', label: 'DTaP', dose: 2 })
    await syncOnce(mom, callAs('tok_mom'))
    await syncOnce(dad, callAs('tok_dad'))
    expect(dad.list()).toMatchObject([{ kind: 'vaccine', dose: 2 }])
    expect(dad.list()[0]).not.toHaveProperty('lot')
  })

  it('refuses a sex that is not girl or boy', async () => {
    const mom = await phone()
    await mom.setSetting('babySex', 'dragon')
    // The phone never sends an invalid value: it stays dirty on the phone and out of the request.
    await syncOnce(mom, callAs('tok_mom'))
    expect((await mom.pendingSettings()).changes).toEqual([])
    expect(await mom.getSetting('babySex')).toBe('dragon')
  })

  it('gives a new household the values from the phone that creates it', async () => {
    const mom = await phone()
    await mom.setSetting('baby', 'Lily')
    await syncOnce(mom, callAs('tok_mom'))
    const dad = await phone()
    await dad.setSetting('baby', 'Max')
    await syncOnce(dad, callAs('tok_dad'))
    expect(await dad.getSetting('baby')).toBe('Max')
    expect(await mom.getSetting('baby')).toBe('Lily')
  })

  it('syncs the schedule settings between phones, keeps household values when a fresh phone joins, and syncs clearing back to automatic', async () => {
    const mom = await phone()
    const dad = await phone()
    await mom.setSetting('dayStart', '06:30')
    await mom.setSetting('nightStart', '20:00')
    await mom.setSetting('wakeWindows', '60,90,120,150')
    await mom.setSetting('napLength', '45')
    await syncOnce(mom, callAs('tok_mom'))

    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    const first = await syncOnce(dad, callAs('tok_dad'))
    expect(first.settingsChanged).toBe(true)
    expect(dad.setting('dayStart')).toBe('06:30')
    expect(dad.setting('nightStart')).toBe('20:00')
    expect(dad.setting('wakeWindows')).toBe('60,90,120,150')
    expect(dad.setting('napLength')).toBe('45')

    // Clearing wakeWindows and napLength back to '' syncs to the other phone.
    await dad.setSetting('wakeWindows', '')
    await dad.setSetting('napLength', '')
    await syncOnce(dad, callAs('tok_dad'))
    const second = await syncOnce(mom, callAs('tok_mom'))
    expect(second.settingsChanged).toBe(true)
    expect(mom.setting('wakeWindows')).toBe('')
    expect(mom.setting('napLength')).toBe('')
  })

  it('returns only the legacy keys to an older app that omits keys, and allows future keys', async () => {
    const mom = await phone()
    await mom.setSetting('baby', 'Lily')
    await mom.setSetting('dayStart', '06:30')
    await mom.setSetting('nightStart', '20:00')
    await syncOnce(mom, callAs('tok_mom'))

    const oldClient = (await callAs('tok_mom')('syncSettings', { changes: [] })) as { settings: { key: string; value: string }[] }
    expect(oldClient.settings).toEqual([{ key: 'baby', value: 'Lily' }])

    const futureClient = (await callAs('tok_mom')('syncSettings', {
      changes: [],
      keys: ['baby', 'dayStart', 'futureKey'],
    })) as { settings: { key: string; value: string }[] }
    expect(futureClient.settings).toEqual([
      { key: 'baby', value: 'Lily' },
      { key: 'dayStart', value: '06:30' },
    ])
  })

  it('never sends the new keys to an app that omits keys or asks for the original 8', async () => {
    const call = callAs('tok_mom')
    await call('syncSettings', {
      changes: [
        { key: 'unit', value: 'ml', onlyIfMissing: false },
        { key: 'list.meds', base: '[]', value: '["Tylenol"]', onlyIfMissing: false },
      ],
      keys: ['unit', 'list.meds'],
    })
    const eight = ['baby', 'birth', 'tummyGoal', 'babySex', 'dayStart', 'nightStart', 'wakeWindows', 'napLength']
    const noKeys = (await call('syncSettings', { changes: [] })) as { settings: { key: string }[] }
    const oldKeys = (await call('syncSettings', { changes: [], keys: eight })) as { settings: { key: string }[] }
    expect(noKeys.settings).toEqual([])
    expect(oldKeys.settings).toEqual([])
  })

  it('applies nothing when the request names another household', async () => {
    const call = callAs('tok_mom')
    const reply = (await call('syncSettings', {
      changes: [{ key: 'unit', value: 'ml', onlyIfMissing: false }],
      keys: ['unit'],
      household: 'some-other-family',
    })) as { settings: { key: string }[] }
    expect(reply.settings).toEqual([])
  })

  it('rejects an invalid schedule setting value', async () => {
    const mom = await phone()
    await mom.setSetting('dayStart', '25:00')
    await syncOnce(mom, callAs('tok_mom'))
    expect((await mom.pendingSettings()).changes).toEqual([])
    expect(await mom.getSetting('dayStart')).toBe('25:00')
  })

  it('shares the baby photo across the household and rejects invalid or outsider writes', async () => {
    const photo1 = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    const photo2 = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='
    const mom = await phone()
    const dad = await phone()
    const gran = await phone()

    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')
    await mom.setSetting('babyPhoto', photo1)
    await syncOnce(mom, callAs('tok_mom'))

    const dadSync = await syncOnce(dad, callAs('tok_dad'))
    expect(dadSync.settingsChanged).toBe(true)
    expect(await dad.getSetting('babyPhoto')).toBe(photo1)

    // Outsider cannot read or overwrite the family's photo.
    await syncOnce(gran, callAs('tok_gran'))
    expect(await gran.getSetting('babyPhoto')).toBeUndefined()

    await dad.setSetting('babyPhoto', photo2)
    await syncOnce(dad, callAs('tok_dad'))
    await syncOnce(mom, callAs('tok_mom'))
    expect(await mom.getSetting('babyPhoto')).toBe(photo2)

    await expect(callAs('tok_mom')('setBabyPhoto', { photo: 'data:image/png;base64,abc' })).rejects.toThrow()
    await expect(callAs('tok_mom')('setBabyPhoto', { photo: `data:image/jpeg;base64,${'A'.repeat(70_000)}` })).rejects.toThrow()
  })

  it('syncs tracker fields across parents, keeps measure insert-only, enforces cap, ignores wrong household, and cleans up on forget', async () => {
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    // Mom creates a tracker and Dad updates its color concurrently: both fields survive.
    await callAs('tok_mom')('syncTrackers', {
      changes: [
        { trackerId: 'vitd', field: 'label', value: 'Vitamin D' },
        { trackerId: 'vitd', field: 'measure', value: 'done' },
      ],
    })
    const dadRes = (await callAs('tok_dad')('syncTrackers', {
      changes: [
        { trackerId: 'vitd', field: 'color', value: '#2e8b57' },
        // Measure is insert-only: trying to change it to 'count' is ignored.
        { trackerId: 'vitd', field: 'measure', value: 'count' },
      ],
    })) as { household: string; fields: { trackerId: string; field: string; value: string }[] }

    expect(dadRes.fields).toEqual(
      expect.arrayContaining([
        { trackerId: 'vitd', field: 'label', value: 'Vitamin D' },
        { trackerId: 'vitd', field: 'measure', value: 'done' },
        { trackerId: 'vitd', field: 'color', value: '#2e8b57' },
      ]),
    )

    // Wrong household id: changes are ignored.
    const wrongRes = (await callAs('tok_mom')('syncTrackers', {
      household: 'wrong-household',
      changes: [{ trackerId: 'vitd', field: 'label', value: 'Should Not Apply' }],
    })) as { fields: { trackerId: string; field: string; value: string }[] }
    expect(wrongRes.fields.find((f) => f.field === 'label')?.value).toBe('Vitamin D')

    // Cap per household (30 trackers): 29 more succeed, 31st is skipped.
    const batch = Array.from({ length: 31 }, (_, i) => ({ trackerId: `tr-${i}`, field: 'label', value: `T${i}` }))
    const capped = (await callAs('tok_mom')('syncTrackers', { changes: batch })) as {
      fields: { trackerId: string; field: string; value: string }[]
    }
    const distinctIds = new Set(capped.fields.map((f) => f.trackerId))
    expect(distinctIds.size).toBe(30)

    // Forgetting the last member deletes household_tracker_field rows.
    await callAs('tok_dad')('deleteMyData', {})
    await callAs('tok_mom')('deleteMyData', {})
    const afterForget = (await callAs('tok_mom')('syncTrackers', { changes: [] })) as { fields: unknown[] }
    expect(afterForget.fields).toEqual([])
  })

  it('syncs custom trackers end-to-end between two phones via syncOnce', async () => {
    const mom = await phone()
    const dad = await phone()
    await join(callAs('tok_mom'), callAs('tok_dad'), 'Dad')

    await mom.createTracker({ label: 'Vitamin D', measure: 'done', icon: 'pill', color: 'sage' })
    await syncOnce(mom, callAs('tok_mom'))

    const dadRes = await syncOnce(dad, callAs('tok_dad'))
    expect(dadRes.settingsChanged).toBe(true)
    const dadTracker = (await dad.listTrackers()).find((t) => t.id === 'vitamin-d')
    expect(dadTracker).toMatchObject({ label: 'Vitamin D', measure: 'done', icon: 'pill', color: 'sage' })
  })

  it('accepts and stores a valid tracker schedule and rejects junk, over-length and Track-on-without-since values', async () => {
    const schedule = 'w135;on;1765000000000;0800,1230'
    const res = (await callAs('tok_mom')('syncTrackers', { changes: [{ trackerId: 'tummy', field: 'schedule', value: schedule }] })) as {
      fields: { trackerId: string; field: string; value: string }[]
    }
    expect(res.fields).toContainEqual({ trackerId: 'tummy', field: 'schedule', value: schedule })

    const nineTimes = 'd;off;0;0100,0200,0300,0400,0500,0600,0700,0800,0900'
    const rejected = ['junk', nineTimes, `d;off;0;${'0800,'.repeat(50)}0900`, 'd;on;0;0800']
    for (const value of rejected) {
      await expect(callAs('tok_mom')('syncTrackers', { changes: [{ trackerId: 'tummy', field: 'schedule', value }] })).rejects.toThrow()
    }
  })

  it('finishes the sync, reports the change as held back and keeps it queued when an old server rejects syncTrackers', async () => {
    const mom = await phone()
    await mom.updateTrackerField('tummy', 'schedule', 'd;off;0;0900')
    const oldServer: Call = async (op, body) => {
      if (op === 'syncTrackers') throw new Error('Server returned 400')
      return callAs('tok_mom')(op, body)
    }
    const res = await syncOnce(mom, oldServer)
    expect(res.heldBack).toBeGreaterThan(0)
    expect(await mom.pendingTrackerChanges()).toContainEqual(expect.objectContaining({ trackerId: 'tummy', field: 'schedule', value: 'd;off;0;0900' }))
  })

  it('drops tracker field rows with names this app does not know instead of failing the sync', async () => {
    const mom = await phone()
    const newerServer: Call = async (op, body) => {
      const res = await callAs('tok_mom')(op, body)
      if (op !== 'syncTrackers') return res
      const { household, fields } = res as { household: string; fields: unknown[] }
      return {
        household,
        fields: [...fields, { trackerId: 'tummy', field: 'futureField', value: 'x' }, { trackerId: 'tummy', field: 'label', value: 'Belly time' }],
      }
    }
    await syncOnce(mom, newerServer)
    expect((await mom.listTrackers()).find((t) => t.id === 'tummy')?.label).toBe('Belly time')
  })
})

/** What one phone does about the night, as the app's effect does it. `written` is that phone's own `autoNightDone`. */
async function nightPass(store: SqliteEventStore, written: Set<string>, now: number): Promise<void> {
  const shown = eventsForChild(store.list(), DEFAULT_CHILD_ID)
  const planned = planNightSleep(shown, DEFAULT_SCHEDULE, now, 'c1', { ...DEFAULT_NIGHT_SLEEP_CONFIG, lookbackNights: 1 }).filter((p) => !written.has(p.id))
  for (const p of planned) {
    written.add(p.id)
    await store.appendWithId({ kind: 'sleep', phase: p.phase, at: p.at, note: NIGHT_SLEEP_NOTE }, p.id, 'Auto')
  }
}

describe('the automatic night wake on two phones', () => {
  const at = (day: number, hh: number, mm = 0) => new Date(2026, 11, day, hh, mm).getTime()
  const NOW = at(11, 10)
  const wakeTimes = (s: SqliteEventStore) => eventsForChild(s.list(), DEFAULT_CHILD_ID).flatMap((e) => (e.kind === 'sleep' && e.phase === 'end' ? [e.at] : []))

  it("gives way to a parent's wake and comes back when it is undone, any number of times", async () => {
    const mom = await phone()
    const dad = await phone()
    const calls = { mom: callAs('tok_mom'), dad: callAs('tok_dad') }
    await join(calls.mom, calls.dad, 'Dad')
    const written = { mom: new Set<string>(), dad: new Set<string>() }
    const settle = async () => {
      for (const _ of [1, 2]) {
        await syncOnce(mom, calls.mom)
        await syncOnce(dad, calls.dad)
      }
      await nightPass(mom, written.mom, NOW)
      await nightPass(dad, written.dad, NOW)
      await syncOnce(mom, calls.mom)
      await syncOnce(dad, calls.dad)
    }
    await mom.append({ kind: 'sleep', phase: 'start', at: at(10, 19, 40) }, 'Mom')
    await nightPass(mom, written.mom, NOW)
    await settle()
    expect(wakeTimes(dad)).toEqual([at(11, 7)])

    for (const _ of [1, 2]) {
      const mine = await dad.append({ kind: 'sleep', phase: 'end', at: at(11, 8, 10) }, 'Dad')
      await settle()
      expect(wakeTimes(mom)).toEqual([at(11, 8, 10)])
      expect(wakeTimes(dad)).toEqual([at(11, 8, 10)])

      await dad.remove(mine.id)
      await settle()
      expect(wakeTimes(mom)).toEqual([at(11, 7)])
      expect(wakeTimes(dad)).toEqual([at(11, 7)])
    }
    expect(mom.list()).toEqual(dad.list())
  })
})

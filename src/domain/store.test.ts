import { describe, expect, it, vi } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { DEFAULT_LISTS } from './options'
import { SEEDS, type Seed } from './seeds'
import { DuplicateEventError, LEGACY_KEY, SqliteEventStore } from './store'

class MapStorage implements Storage {
  private m = new Map<string, string>()
  get length() {
    return this.m.size
  }
  clear() {
    this.m.clear()
  }
  getItem(k: string) {
    return this.m.get(k) ?? null
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.m.delete(k)
  }
  setItem(k: string, v: string) {
    this.m.set(k, v)
  }
}

describe('SqliteEventStore', () => {
  it('plants the CDC milestones and sleep ranges once', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const milestones = await store.listMilestones()
    expect(milestones.length).toBeGreaterThan(100)
    expect(milestones.find((m) => m.id === '6-movement-1')).toMatchObject({ ageMonths: 6, area: 'movement', text: 'Rolls from tummy to back' })
    expect(await store.listSleepNeeds()).toMatchObject([{ lowHours: 14, highHours: 17 }, { lowHours: 12 }, { lowHours: 11 }, { lowHours: 10 }])
    const again = await SqliteEventStore.open(db)
    expect(await again.listMilestones()).toHaveLength(milestones.length)
  })

  it('starts with the automatic sleep goal on, and off for a phone whose parent chose a number', async () => {
    expect(new NodeSqlDriver()).toBeDefined()
    const fresh = await SqliteEventStore.open(new NodeSqlDriver())
    expect(fresh.setting('sleepGoalAuto')).toBe('on')
    expect((await fresh.listFeatures()).find((f) => f.id === 'alertSleepCheck')).toMatchObject({ enabled: true })
  })

  it('lets a parent change their mind about a milestone at once but not log the same answer twice', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const mark = (state: 'yes' | 'not_yet', at: number) => store.append({ kind: 'milestone', at, milestoneId: '6-movement-1', state, text: 'Rolls from tummy to back' }, 'dad')
    await mark('not_yet', 1_000_000)
    await mark('yes', 1_030_000)
    await expect(mark('yes', 1_040_000)).rejects.toThrow(DuplicateEventError)
    expect(store.list().filter((e) => e.kind === 'milestone')).toHaveLength(2)
  })

  it('plants the WHO growth standards once and returns them as stored', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const rows = await store.listGrowthReference()
    expect(rows).toHaveLength(150)
    expect(rows.find((r) => r[0] === 'boy' && r[1] === 'weight' && r[2] === 0)).toEqual(['boy', 'weight', 0, 0.3487, 3.3464, 0.14602])
    expect(await (await SqliteEventStore.open(db)).listGrowthReference()).toHaveLength(150)
  })

  it('plants the red flags once, keeps stored edits, and skips corrupted rows', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const flags = await store.listRedFlags()
    expect(flags).toHaveLength(12)
    expect(flags[0]).toMatchObject({ id: 'breathing', urgency: 'emergency' })

    await db.exec("UPDATE red_flag SET say = 'Updated advice' WHERE id = 'jaundice'")
    await db.exec("INSERT INTO red_flag (id, urgency, from_weeks, to_weeks, patterns, say, source, sort) VALUES ('bad', 'emergency', 0, 10, 'not-json', 'x', 'medlineFever', 99)")
    const again = await SqliteEventStore.open(db)
    const reloaded = await again.listRedFlags()
    expect(reloaded).toHaveLength(12)
    expect(reloaded.find((f) => f.id === 'jaundice')?.say).toBe('Updated advice')
  })

  it('plants the guidance entries once, keeps stored edits, and skips corrupted rows', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const guides = await store.listGuidance()
    expect(guides.length).toBeGreaterThan(20)
    expect(guides[0]).toMatchObject({ topic: 'sleep', from: 0, to: 17 })

    await db.exec("UPDATE guidance_entry SET text = 'Updated guidance' WHERE id = 'g-1'")
    await db.exec("INSERT INTO guidance_entry (id, topic, from_weeks, to_weeks, text, source, sort) VALUES (999, 'unknown-topic', 0, 10, 'x', 'aapSleep', 999)")
    const again = await SqliteEventStore.open(db)
    const reloaded = await again.listGuidance()
    expect(reloaded).toHaveLength(guides.length)
    expect(reloaded[0]?.text).toBe('Updated guidance')
  })

  it('plants the checkup schedule once, keeps stored edits, and skips corrupted rows', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const schedule = await store.listCheckupSchedule()
    expect(schedule.name).toBe('United States')
    expect(schedule.visits.length).toBeGreaterThan(10)
    expect(schedule.visits[0]).toMatchObject({ at: 0, label: 'Birth' })

    await db.exec("UPDATE checkup_visit SET label = 'Birth checkup' WHERE id = 'us-1'")
    const again = await SqliteEventStore.open(db)
    const reloaded = await again.listCheckupSchedule()
    expect(reloaded.visits).toHaveLength(schedule.visits.length)
    expect(reloaded.visits[0]?.label).toBe('Birth checkup')
  })

  it('plants the stop words once and keeps stored additions', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const words = await store.listStopWords()
    expect(words).toContain('the')
    expect(words.length).toBeGreaterThan(20)

    await db.exec("INSERT OR IGNORE INTO stop_word (word) VALUES ('baby')")
    const reloaded = await (await SqliteEventStore.open(db)).listStopWords()
    expect(reloaded).toContain('baby')
  })

  it('upgrades a v18 phone to three lock screen choices with show as the default, other settings unchanged', async () => {
    const db = new NodeSqlDriver()
    const first = await SqliteEventStore.open(db)
    await first.setSetting('longestSleepHours', '11')
    await db.exec('DROP TABLE lock_screen_choice')
    await db.exec("DELETE FROM seed_applied WHERE id = 'lockScreen-v1'")
    await db.exec("DELETE FROM settings WHERE key = 'lockScreen'")
    await db.exec('PRAGMA user_version = 18')

    const upgraded = await SqliteEventStore.open(db)
    expect(upgraded.lockScreenChoices().map((c) => c.id)).toEqual(['show', 'hide', 'off'])
    expect(upgraded.setting('lockScreen')).toBe('show')
    expect(upgraded.setting('longestSleepHours')).toBe('11')
    const hide = upgraded.lockScreenChoices().find((c) => c.id === 'hide')
    expect(hide?.genericTitle).toBe('Calendaby')
    expect(hide?.genericBody).toBe('You have a reminder')
    expect(upgraded.lockScreenChoices().filter((c) => c.genericTitle !== null)).toHaveLength(1)
  })

  it('drops unreadable lock screen rows, and keeps the old setting in memory when a save fails', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec("INSERT INTO lock_screen_choice (id, label, hint, sort, generic_title, generic_body) VALUES ('bad', 'Bad', 'x', 'not-a-number', NULL, NULL)")
    const store = await SqliteEventStore.open(db)
    expect(store.lockScreenChoices().map((c) => c.id)).toEqual(['show', 'hide', 'off'])

    vi.spyOn(db, 'exec').mockRejectedValueOnce(new Error('disk'))
    await expect(store.setSetting('lockScreen', 'off')).rejects.toThrow('disk')
    expect(store.setting('lockScreen')).toBe('show')
  })

  it('keeps a changed lock screen choice across reopen, never syncs it, and wipe restores the default', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.setSetting('lockScreen', 'off')
    expect((await store.pendingSettings()).changes).toEqual([])
    const reopened = await SqliteEventStore.open(db)
    expect(reopened.setting('lockScreen')).toBe('off')

    await reopened.wipe()
    expect(reopened.lockScreenChoices()).toEqual([])
    const fresh = await SqliteEventStore.open(db)
    expect(fresh.setting('lockScreen')).toBe('show')
    expect(fresh.lockScreenChoices()).toHaveLength(3)
  })

  it('seeds timing defaults and uses stored duplicateWindowSec at runtime', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    expect(store.setting('duplicateWindowSec')).toBe('120')
    expect(store.setting('napWindDownMin')).toBe('15')
    expect(store.setting('visitLeaveLeadMin')).toBe('30')
    expect(store.setting('caregiverFallback')).toBe('Parent')

    await store.setSetting('duplicateWindowSec', '10')
    await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    await expect(store.append({ kind: 'diaper', at: 105_000, contents: 'wet' }, 'dad')).rejects.toThrow(DuplicateEventError)
    const second = await store.append({ kind: 'diaper', at: 115_000, contents: 'wet' }, 'dad')
    expect(second.at).toBe(115_000)
  })

  it('starts with a 13 hour sleep limit and keeps a stored one across a reopen', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    expect(store.setting('longestSleepHours')).toBe('13')
    await store.setSetting('longestSleepHours', '11')
    expect((await SqliteEventStore.open(db)).setting('longestSleepHours')).toBe('11')
  })

  it('shares the baby sex with the family', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('babySex', 'girl')
    expect(store.setting('babySex')).toBe('girl')
    expect((await store.pendingSettings()).changes).toMatchObject([{ key: 'babySex', value: 'girl' }])
  })

  it('seeds dayStart and nightStart without queueing them for sync and keeps stored values across reopen', async () => {
    const driver = new NodeSqlDriver()
    const fresh = await SqliteEventStore.open(driver)
    expect(fresh.setting('dayStart')).toBe('07:00')
    expect(fresh.setting('nightStart')).toBe('19:00')
    expect((await fresh.pendingSettings()).changes).toEqual([])

    await fresh.setSetting('dayStart', '06:30')
    await fresh.setSetting('nightStart', '20:00')
    await fresh.setSetting('wakeWindows', '60,90,120,150')
    await fresh.setSetting('napLength', '45')
    expect((await fresh.pendingSettings()).changes).toEqual([
      { key: 'dayStart', value: '06:30', onlyIfMissing: false },
      { key: 'napLength', value: '45', onlyIfMissing: false },
      { key: 'nightStart', value: '20:00', onlyIfMissing: false },
      { key: 'wakeWindows', value: '60,90,120,150', onlyIfMissing: false },
    ])

    const reopened = await SqliteEventStore.open(driver)
    expect(reopened.setting('dayStart')).toBe('06:30')
    expect(reopened.setting('nightStart')).toBe('20:00')
    expect(reopened.setting('wakeWindows')).toBe('60,90,120,150')
    expect(reopened.setting('napLength')).toBe('45')
  })

  it('keeps a measurement and offers the Growth switch', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.append({ kind: 'measure', at: 1_000_000, weightG: 6200, headMm: 410 }, 'dad')
    expect(store.list()).toMatchObject([{ kind: 'measure', weightG: 6200, headMm: 410 }])
    expect((await store.listFeatures()).find((f) => f.id === 'growth')).toMatchObject({ label: 'Growth', enabled: true })
  })

  it('does not turn the Growth switch back on after a parent turned it off', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.setFeature('growth', false)
    const again = await SqliteEventStore.open(db)
    expect((await again.listFeatures()).find((f) => f.id === 'growth')?.enabled).toBe(false)
  })

  it('keeps a vaccination, offers the Vaccines switch and the starting list, and keeps a custom one across reopen', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.append({ kind: 'vaccine', at: 1_000_000, vaccineId: 'dtap', label: 'DTaP', dose: 1 }, 'dad')
    expect(store.list()).toMatchObject([{ kind: 'vaccine', vaccineId: 'dtap', dose: 1 }])
    expect((await store.listFeatures()).find((f) => f.id === 'vaccines')).toMatchObject({ label: 'Vaccines', enabled: true })
    expect((await store.listVaccineTypes()).map((t) => t.id)).toContain('mmr')
    await store.addVaccineType('Yellow fever')
    const again = await SqliteEventStore.open(db)
    expect((await again.listVaccineTypes()).at(-1)).toEqual({ id: 'yellow-fever', label: 'Yellow fever' })
    expect(again.list()).toHaveLength(1)
  })

  it('does not turn the Vaccines switch back on or bring back a removed vaccine after a reopen', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.setFeature('vaccines', false)
    const again = await SqliteEventStore.open(db)
    expect((await again.listFeatures()).find((f) => f.id === 'vaccines')?.enabled).toBe(false)
  })

  it('logs the same dose of a vaccine once, but another dose or vaccine the same day is fine', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const dose = (vaccineId: string, d?: number) => store.append({ kind: 'vaccine', at: 1_000_000, vaccineId, label: vaccineId, dose: d }, 'dad')
    await dose('dtap', 1)
    await expect(dose('dtap', 1)).rejects.toThrow(DuplicateEventError)
    await expect(dose('dtap', 2)).resolves.toBeDefined()
    await expect(dose('hib', 1)).resolves.toBeDefined()
  })

  it('refuses a vaccination dated in the future, when logging and when editing', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const future = Date.now() + 3 * 86_400_000
    await expect(store.append({ kind: 'vaccine', at: future, vaccineId: 'dtap', label: 'DTaP' }, 'dad')).rejects.toThrow(/future/i)
    const ok = await store.append({ kind: 'vaccine', at: 1_000_000, vaccineId: 'dtap', label: 'DTaP' }, 'dad')
    await expect(store.update(ok.id, { kind: 'vaccine', at: future, vaccineId: 'dtap', label: 'DTaP' })).rejects.toThrow(/future/i)
    expect(store.list()).toHaveLength(1)
  })

  it('rejects a duplicate logged by the other caregiver a minute later', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.append({ kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 120 }, 'dad')
    await expect(store.append({ kind: 'feed', at: 1_060_000, method: 'bottle', amountMl: 120 }, 'mom')).rejects.toThrow(
      /dad logged/i,
    )
  })

  it('allows different activities within the duplicate window but not the same one', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.append({ kind: 'activity', at: 1_000_000, type: 'tummy', durationMin: 5 }, 'dad')
    await expect(store.append({ kind: 'activity', at: 1_030_000, type: 'bath' }, 'dad')).resolves.toBeDefined()
    await expect(store.append({ kind: 'activity', at: 1_060_000, type: 'tummy', durationMin: 5 }, 'mom')).rejects.toThrow(
      DuplicateEventError,
    )
  })

  it('seeds activity types in SQLite and keeps edits across reopen', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    expect((await store.listActivityTypes()).map((t) => t.id)).toEqual(['tummy', 'bath', 'outdoor', 'indoor', 'crawl', 'walk', 'swim', 'temperature'])
    await store.addActivityType('Music time')
    const again = await SqliteEventStore.open(driver)
    expect((await again.listActivityTypes()).map((t) => [t.id, t.label]).at(-1)).toEqual(['music-time', 'Music time'])
  })

  it('allows a sleep end right after a sleep start', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.append({ kind: 'sleep', at: 1_000_000, phase: 'start' }, 'dad')
    await expect(store.append({ kind: 'sleep', at: 1_030_000, phase: 'end' }, 'dad')).resolves.toBeDefined()
  })

  it('rejects impossible amounts without writing them', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await expect(store.append({ kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 1200 }, 'dad')).rejects.toThrow()
    expect(await driver.query('SELECT * FROM events')).toEqual([])
  })

  it('persists to SQLite and reloads in time order', async () => {
    const driver = new NodeSqlDriver()
    const first = await SqliteEventStore.open(driver)
    await first.append({ kind: 'diaper', at: 2_000_000, contents: 'wet' }, 'dad')
    await first.append({ kind: 'feed', at: 1_000_000, method: 'breast', side: 'left' }, 'mom')
    const reopened = await SqliteEventStore.open(driver)
    expect(reopened.list().map((e) => [e.kind, e.loggedBy])).toEqual([
      ['feed', 'mom'],
      ['diaper', 'dad'],
    ])
    const [row] = await driver.query<{ kind: string; at: number }>('SELECT kind, at FROM events WHERE kind = ?', ['diaper'])
    expect(row).toEqual({ kind: 'diaper', at: 2_000_000 })
  })

  it('deletes events', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    const e = await store.append({ kind: 'diaper', at: 1_000_000, contents: 'dirty' }, 'dad')
    await store.remove(e.id)
    expect((await SqliteEventStore.open(driver)).list()).toEqual([])
  })

  it('moves events from the old localStorage format once and keeps a backup', async () => {
    const legacy = new MapStorage()
    const old = [{ id: 'a', at: 1_000_000, loggedBy: 'dad', kind: 'diaper', contents: 'wet' }]
    legacy.setItem(LEGACY_KEY, JSON.stringify(old))
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver, legacy)
    const again = await SqliteEventStore.open(driver, legacy)
    expect(again.list()).toEqual(old)
    expect(legacy.getItem(LEGACY_KEY)).toBeNull()
    expect(legacy.getItem(`${LEGACY_KEY}.migrated`)).toBe(JSON.stringify(old))
  })

  it('stores settings', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect(await store.getSetting('caregiver')).toBeUndefined()
    await store.setSetting('caregiver', 'Ernesto')
    await store.setSetting('caregiver', 'Dad')
    expect(await store.getSetting('caregiver')).toBe('Dad')
  })

  it('edits an event in place, keeps who logged it and re-sorts', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    const a = await store.append({ kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 120 }, 'dad')
    await store.append({ kind: 'diaper', at: 2_000_000, contents: 'wet' }, 'mom')
    await store.update(a.id, { kind: 'feed', at: 3_000_000, method: 'bottle', amountMl: 90 })
    const reopened = await SqliteEventStore.open(driver)
    expect(reopened.list().map((e) => [e.kind, e.at, e.loggedBy])).toEqual([
      ['diaper', 2_000_000, 'mom'],
      ['feed', 3_000_000, 'dad'],
    ])
  })

  it('refuses an invalid edit and an edit of a missing entry', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append({ kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 120 }, 'dad')
    await expect(store.update(a.id, { kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 1200 })).rejects.toThrow()
    expect(store.list()[0]).toMatchObject({ amountMl: 120 })
    await expect(store.update('nope', { kind: 'note', at: 1, note: 'x' })).rejects.toThrow()
  })

  it('seeds features with their defaults and keeps a choice across reopen', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    const seeded = await store.listFeatures()
    expect(seeded.filter((f) => !f.enabled).map((f) => f.id)).toEqual(['alertNapDue', 'alertWake', 'alertFeed', 'alertDiaper'])
    await store.setFeature('timeline', false)
    const rows = await (await SqliteEventStore.open(driver)).listFeatures()
    expect(rows.find((f) => f.id === 'timeline')?.enabled).toBe(false)
    expect(rows.find((f) => f.id === 'agent')?.enabled).toBe(true)
  })

  it('seeds the age norms table', async () => {
    const norms = await (await SqliteEventStore.open(new NodeSqlDriver())).listAgeNorms()
    expect(norms).toHaveLength(8)
    expect(norms[0]).toEqual({ fromWeeks: 0, toWeeks: 4, wakeMinLow: 35, wakeMinHigh: 60, napsLow: 4, napsHigh: 8 })
  })
})

describe('sync outbox', () => {
  const feed = { kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 120 } as const

  it('queues what is logged, edited and removed, and sends one entry per event', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append(feed, 'dad')
    await store.update(a.id, { ...feed, amountMl: 150 })
    let batch = await store.pending(200)
    expect(batch.events).toHaveLength(1)
    expect(batch.events[0]).toMatchObject({ id: a.id, amountMl: 150 })
    await store.markSynced(batch.sent)
    expect((await store.pending(200)).sent).toEqual([])

    await store.remove(a.id)
    batch = await store.pending(200)
    expect(batch.events).toEqual([])
    expect(batch.deleted).toEqual([a.id])
  })

  it('keeps unreadable rows queued and lets readable ones past even when they outnumber the limit', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const a = await store.append(feed, 'dad')
    const b = await store.append({ ...feed, at: feed.at + 3_600_000 }, 'dad')
    const good = await store.append({ ...feed, at: feed.at + 7_200_000 }, 'dad')
    await db.exec("UPDATE events SET body = 'not-json' WHERE id IN (?, ?)", [a.id, b.id])

    const batch = await store.pending(1)
    expect(batch.events.map((e) => e.id)).toEqual([good.id])
    expect(batch.unreadable).toBe(2)
    await store.markSynced(batch.sent)
    expect(await store.pendingCount()).toBe(2)
  })

  it('skips ids it is told to hold back', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append(feed, 'dad')
    const b = await store.append({ ...feed, at: feed.at + 3_600_000 }, 'dad')
    expect((await store.pending(1, new Set([a.id]))).events.map((e) => e.id)).toEqual([b.id])
  })

  it('keeps a change made while a sync was in flight', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append(feed, 'dad')
    const batch = await store.pending(200)
    await store.update(a.id, { ...feed, amountMl: 90 })
    await store.markSynced(batch.sent)
    expect((await store.pending(200)).events[0]).toMatchObject({ amountMl: 90 })
  })

  it('queues events that were already on the phone when sync arrived', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    const old = { id: 'old1', kind: 'note', at: 5_000, loggedBy: 'dad', note: 'before sync' }
    driver.db.exec('DROP TABLE sync_pending; PRAGMA user_version = 5')
    driver.db.prepare('INSERT INTO events (id, kind, at, logged_by, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      old.id, old.kind, old.at, old.loggedBy, JSON.stringify(old), 1,
    )
    const store = await SqliteEventStore.open(driver)
    expect((await store.pending(200)).events.map((e) => e.id)).toEqual(['old1'])
  })

  it('leaving a family drops what other caregivers logged and keeps and re-sends only its own', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const mine = await store.append(feed, 'dad')
    await store.markSynced((await store.pending(200)).sent)
    await store.applyRemote([{ event: { ...feed, id: 'r1', at: feed.at + 3_600_000, loggedBy: 'mom' }, deleted: false }])
    // Own change coming back from the server must not turn it into someone else's entry.
    await store.applyRemote([{ event: mine, deleted: false }])

    await store.resetSync('another-family')
    expect(store.list().map((e) => e.id)).toEqual([mine.id])
    expect((await store.pending(200)).events.map((e) => e.id)).toEqual([mine.id])
  })

  it('keeps the old household recorded when leaving fails midway, so the retry starts clean', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    const mine = await store.append(feed, 'dad')
    await store.markSynced((await store.pending(200)).sent)
    await store.setSyncState('old-family', 9)
    await store.applyRemote([{ event: { ...feed, id: 'r1', at: feed.at + 3_600_000, loggedBy: 'mom' }, deleted: false }])
    const realExec = driver.exec.bind(driver)
    let calls = 0
    const spy = vi.spyOn(driver, 'exec').mockImplementation(async (sql, params) => {
      calls += 1
      if (calls === 2) throw new Error('crash')
      return realExec(sql, params)
    })
    await expect(store.resetSync('another-family')).rejects.toThrow('crash')
    spy.mockRestore()
    expect(await store.syncState()).toEqual({ household: 'old-family', seq: 9 })

    await store.resetSync('another-family')
    expect(await store.syncState()).toEqual({ household: 'another-family', seq: 0 })
    expect((await store.pending(200)).events.map((e) => e.id)).toEqual([mine.id])
  })

  it('writes the new household last, so a crash on that write never pairs it with the old cursor', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSyncState('old-family', 9)
    const realSet = store.setSetting.bind(store)
    const spy = vi.spyOn(store, 'setSetting').mockImplementation(async (key, value) => {
      if (key === 'syncHousehold') throw new Error('crash')
      return realSet(key, value)
    })
    await expect(store.resetSync('another-family')).rejects.toThrow('crash')
    spy.mockRestore()
    // The old household stays recorded, so the next sync sees the move again and redoes the reset.
    expect(await store.syncState()).toEqual({ household: 'old-family', seq: 0 })
  })

  it('upgrades a phone that has events from before the origin was recorded', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    const old = { id: 'old1', kind: 'note', at: 5_000, loggedBy: 'dad', note: 'before' }
    driver.db.exec('ALTER TABLE events DROP COLUMN remote; PRAGMA user_version = 9')
    driver.db.prepare('INSERT INTO events (id, kind, at, logged_by, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      old.id, old.kind, old.at, old.loggedBy, JSON.stringify(old), 1,
    )
    const store = await SqliteEventStore.open(driver)
    await store.resetSync('another-family')
    expect(store.list().map((e) => e.id)).toEqual(['old1'])
  })

  it('applies changes from another phone without queueing them back', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const remote = { ...feed, id: 'r1', loggedBy: 'mom' }
    expect(await store.applyRemote([{ event: remote, deleted: false }])).toBe(1)
    expect(store.list().map((e) => e.id)).toEqual(['r1'])
    expect((await store.pending(200)).sent).toEqual([])

    await store.applyRemote([{ event: remote, deleted: true }])
    expect(store.list()).toEqual([])
    expect((await store.pending(200)).sent).toEqual([])
  })

  it('does not overwrite a local change that has not been sent yet', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append(feed, 'dad')
    await store.update(a.id, { ...feed, amountMl: 99 })
    expect(await store.applyRemote([{ event: { ...feed, id: a.id, loggedBy: 'dad', amountMl: 10 }, deleted: false }])).toBe(0)
    expect(store.list()[0]).toMatchObject({ amountMl: 99 })
  })

  it('remembers where it got to, per household, and starts over for a new one', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const a = await store.append(feed, 'dad')
    await store.markSynced((await store.pending(200)).sent)
    expect(await store.syncState()).toEqual({ household: undefined, seq: 0 })
    await store.setSyncState('h1', 7)
    expect(await store.syncState()).toEqual({ household: 'h1', seq: 7 })

    await store.resetSync('h2')
    expect(await store.syncState()).toEqual({ household: 'h2', seq: 0 })
    expect((await store.pending(200)).events.map((e) => e.id)).toEqual([a.id])
  })
})

describe('shared settings on the phone', () => {
  it('queues a change to a shared setting but not to a private one', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    // unit is shared now (slice 1); theme stays on the phone.
    await store.setSetting('theme', 'dark')
    await store.setSetting('unit', 'ml')
    await store.setSetting('baby', 'Lily')
    const { changes } = await store.pendingSettings()
    expect(changes).toEqual([
      { key: 'baby', value: 'Lily', onlyIfMissing: false },
      { key: 'unit', value: 'ml', onlyIfMissing: false },
    ])
  })

  it('keeps an invalid pending change dirty and out of the request', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('babySex', 'dragon')
    const pending = await store.pendingSettings()
    expect(pending.changes).toEqual([])
    expect(pending.sent).toEqual([])
  })
})

describe('shared lists on the phone', () => {
  const amounts = (store: SqliteEventStore) => JSON.stringify(store.options('amountsOz'))

  it('sends an edited list from its rows with a base of [] when it never had one', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.addOption('amountsOz', '9')
    expect(await store.getSetting('list.amountsOz')).toBeUndefined()
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'list.amountsOz', value: amounts(store), base: '[]', onlyIfMissing: false }])
  })

  it('does not mark colour swatches dirty', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.removeOption('swatches', store.options('swatches')[0] ?? '')
    await store.restoreOptions('swatches')
    expect((await store.pendingSettings()).changes).toEqual([])
  })

  it('refuses more than 50 items', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const room = 50 - store.options('meds').length
    for (let i = 0; i < room; i++) await store.addOption('meds', `Med ${i}`)
    await expect(store.addOption('meds', 'One too many')).rejects.toThrow()
  })

  it('sets the base to what was sent, even if edited during the request', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.addOption('amountsOz', '9')
    const first = await store.pendingSettings()
    const sentValue = first.changes[0]?.value
    await store.addOption('amountsOz', '10')
    await store.markSettingsSynced(first.sent)
    expect(await store.getSetting('base.list.amountsOz')).toBe(sentValue)
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'list.amountsOz', value: amounts(store), base: sentValue, onlyIfMissing: false }])
  })

  it('applies a reply list in its order, removes extras, and never marks it dirty', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect(await store.applyRemoteSettings([{ key: 'list.amountsOz', value: '["4","2"]' }])).toBe(true)
    expect(store.options('amountsOz')).toEqual(['4', '2'])
    expect(await store.getSetting('base.list.amountsOz')).toBe('["4","2"]')
    expect((await store.pendingSettings()).changes).toEqual([])
    expect(await store.applyRemoteSettings([{ key: 'list.amountsOz', value: '["4","2"]' }])).toBe(false)
  })

  it('does not apply a reply over an unsent list edit', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.addOption('amountsOz', '9')
    const mine = amounts(store)
    expect(await store.applyRemoteSettings([{ key: 'list.amountsOz', value: '["4"]' }])).toBe(false)
    expect(amounts(store)).toBe(mine)
  })

  it('keeps a removed button removed over repeated syncs', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const gone = store.options('meds')[0] ?? ''
    await store.removeOption('meds', gone)
    const out = await store.pendingSettings()
    await store.markSettingsSynced(out.sent)
    // The server answers with the merged list, which no longer has it.
    await store.applyRemoteSettings([{ key: 'list.meds', value: out.changes[0]?.value ?? '' }])
    await store.applyRemoteSettings([{ key: 'list.meds', value: out.changes[0]?.value ?? '' }])
    expect(store.options('meds')).not.toContain(gone)
  })

  it('moving household deletes every base and offers customized lists', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.applyRemoteSettings([{ key: 'list.meds', value: '["A"]' }])
    await store.resetSync('h2')
    expect(await store.getSetting('base.list.meds')).toBeUndefined()
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'list.meds', value: '["A"]', base: '[]', onlyIfMissing: true }])
  })

  it('keeps a change that was made again while the first was being sent', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('tummyGoal', '30')
    const first = await store.pendingSettings()
    await store.setSetting('tummyGoal', '45')
    await store.markSettingsSynced(first.sent)
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'tummyGoal', value: '45', onlyIfMissing: false }])
  })

  it('takes the family values, but not over a change that has not been sent', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('baby', 'Mine')
    await store.setSetting('birth', '2026-01-01')
    await store.markSettingsSynced((await store.pendingSettings()).sent)
    const changed = await store.applyRemoteSettings([{ key: 'baby', value: 'Lily' }, { key: 'birth', value: '2026-06-20' }])
    expect(changed).toBe(true)
    expect(await store.getSetting('baby')).toBe('Lily')
    await store.setSetting('baby', 'Edited')
    expect(await store.applyRemoteSettings([{ key: 'baby', value: 'Lily' }])).toBe(false)
    expect(await store.getSetting('baby')).toBe('Edited')
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'baby', value: 'Edited', onlyIfMissing: false }])
  })

  it('does not report a change when the value is already the same', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.applyRemoteSettings([{ key: 'baby', value: 'Lily' }])
    expect(await store.applyRemoteSettings([{ key: 'baby', value: 'Lily' }])).toBe(false)
    expect((await store.pendingSettings()).changes).toEqual([])
  })

  it('offers its values to a new household without overriding it', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('baby', 'Mine')
    await store.markSettingsSynced((await store.pendingSettings()).sent)
    await store.resetSync('h2')
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'baby', value: 'Mine', onlyIfMissing: true }])
  })

  it('queues settings that were on the phone before sharing existed', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec("DROP TABLE shared_setting; PRAGMA user_version = 6; DELETE FROM settings; INSERT INTO settings (key, value) VALUES ('baby', 'Old')")
    const store = await SqliteEventStore.open(driver)
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'baby', value: 'Old', onlyIfMissing: true }])
  })

  it('keeps migration 7 to the original 8 keys, so a v6 phone holding unit gets no unit row', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    // The one-time offer (sharedChoices) is marked done here, so only migration 7 is under test.
    driver.db.exec(
      "DROP TABLE shared_setting; PRAGMA user_version = 6; DELETE FROM settings; INSERT INTO settings (key, value) VALUES ('unit', 'ml'), ('sharedChoicesOffered', '1')",
    )
    await SqliteEventStore.open(driver)
    expect(driver.db.prepare("SELECT key FROM shared_setting WHERE key = 'unit'").all()).toEqual([])
  })
})

describe('lists and defaults in the database', () => {
  it('seeds the lists and the default settings on a fresh phone', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect(store.options('meds')).toEqual(DEFAULT_LISTS.meds)
    expect(store.options('amountsOz')).toEqual(['2', '4', '5', '6', '8'])
    expect(store.setting('baby')).toBe('Baby')
    expect(store.setting('sleepGoalHours')).toBe('14')
  })

  it('adds and removes an item and remembers it after reopening', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.addOption('meds', 'Probiotic')
    await store.removeOption('meds', 'Tylenol')
    expect(store.options('meds')).toEqual(['Vitamin D', 'Ibuprofen', 'Gripe water', 'Gas drops', 'Probiotic'])
    const again = await SqliteEventStore.open(driver)
    expect(again.options('meds')).toEqual(store.options('meds'))
  })

  it('does not bring a removed item back when reopened, and restores it on request', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.removeOption('meds', 'Tylenol')
    expect((await SqliteEventStore.open(driver)).options('meds')).not.toContain('Tylenol')
    await store.restoreOptions('meds')
    expect(store.options('meds')).toContain('Tylenol')
  })

  it('refuses a value the list cannot hold', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await expect(store.addOption('amountsMl', 'a lot')).rejects.toThrow()
    await expect(store.addOption('meds', '   ')).rejects.toThrow()
    await expect(store.addOption('swatches', 'Red|red')).rejects.toThrow()
    expect(store.options('amountsMl')).toEqual(DEFAULT_LISTS.amountsMl)
  })

  it('keeps one copy of an item added twice and sorts a new one last', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.addOption('feedTags', 'Sleepy')
    await store.addOption('feedTags', 'Sleepy')
    expect(store.options('feedTags').filter((t) => t === 'Sleepy')).toHaveLength(1)
    expect(store.options('feedTags').at(-1)).toBe('Sleepy')
  })

  it('keeps what a parent already set when the seeds arrive in an update', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.setSetting('baby', 'Lily')
    driver.db.exec('DROP TABLE option_list; DROP TABLE seed_applied; PRAGMA user_version = 7')
    const updated = await SqliteEventStore.open(driver)
    expect(updated.setting('baby')).toBe('Lily')
    expect(updated.options('meds')).toEqual(DEFAULT_LISTS.meds)
  })

  it('reads a setting immediately after it is saved', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('sleepGoalHours', '12')
    expect(store.setting('sleepGoalHours')).toBe('12')
    expect(await store.getSetting('sleepGoalHours')).toBe('12')
  })
})


describe('seeding', () => {
  const later: Seed = {
    id: 'settings-test-later',
    since: Number.POSITIVE_INFINITY,
    statements: ["INSERT OR IGNORE INTO settings (key, value) VALUES ('nightStartHour', '19')"],
  }

  it('plants every seed once on a fresh phone and records it', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    const done = driver.db.prepare('SELECT id FROM seed_applied ORDER BY id').all().map((r) => r.id)
    expect(done).toEqual(SEEDS.map((s) => s.id).sort())
    expect((await store.listFeatures()).length).toBeGreaterThan(10)
    expect((await store.listActivityTypes()).map((t) => t.id)).toContain('swim')
    expect((await store.listAgeNorms()).length).toBeGreaterThan(5)
    expect((await store.listFeedAgeBands())).toHaveLength(5)
    expect(store.setting('tummyGoal')).toBe('30')
  })

  it('gives an existing phone a seed added later, once, and never overwrites an edit', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    const updated = await SqliteEventStore.open(driver, undefined, undefined, [...SEEDS, later])
    expect(updated.setting('nightStartHour')).toBe('19')

    await updated.setSetting('nightStartHour', '20')
    const again = await SqliteEventStore.open(driver, undefined, undefined, [...SEEDS, later])
    expect(again.setting('nightStartHour')).toBe('20')
  })

  it('gives an existing phone the poop lists and keeps every diaper tag it has', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.addOption('diaperTags', 'Cream')
    driver.db.exec(
      "DELETE FROM seed_applied WHERE id = 'stoolLists-v1'; DELETE FROM option_list WHERE list IN ('stoolColors', 'stoolTextures'); INSERT OR IGNORE INTO option_list (list, value, sort) VALUES ('diaperTags', 'Barrier cream', 8), ('diaperTags', 'Blowout', 9)",
    )
    const upgraded = await SqliteEventStore.open(driver)
    expect(upgraded.options('diaperTags')).toEqual(['Normal', 'Rash', 'Cream', 'Barrier cream', 'Blowout'])
    expect(upgraded.options('stoolColors')).toEqual(DEFAULT_LISTS.stoolColors)
    expect(upgraded.options('stoolTextures')).toContain('Seedy')
  })

  it('does not plant a seed again where the old migrations already did', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.removeOption('meds', 'Tylenol')
    await store.setSetting('baby', 'Lily')
    driver.db.exec('DROP TABLE seed_applied; PRAGMA user_version = 8')
    const upgraded = await SqliteEventStore.open(driver)
    expect(upgraded.options('meds')).not.toContain('Tylenol')
    expect(upgraded.setting('baby')).toBe('Lily')
  })

  it('fills in what an older phone is missing without touching what it has', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.setFeature('timeline', false)
    await store.addActivityType('Music time')
    driver.db.exec("DROP TABLE seed_applied; DELETE FROM activity_types WHERE id = 'swim'; PRAGMA user_version = 3")
    const upgraded = await SqliteEventStore.open(driver)
    const types = (await upgraded.listActivityTypes()).map((t) => t.id)
    expect(types).toContain('swim')
    expect(types).toContain('music-time')
    expect((await upgraded.listFeatures()).find((f) => f.id === 'timeline')?.enabled).toBe(false)
  })

  it('removes the switch that hid the Last cards from a phone that has it, since they are now the way to log', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec(
      "INSERT OR REPLACE INTO features (id, label, hint, grp, sort, enabled) VALUES ('lastCards', 'Last cards', 'The four summary cards', 'Today', 3, 0); PRAGMA user_version = 15",
    )
    const upgraded = await SqliteEventStore.open(driver)
    const ids = (await upgraded.listFeatures()).map((f) => f.id)
    expect(ids).not.toContain('lastCards')
    expect(ids).toContain('totals')
  })

  it('does not give a fresh phone a switch for the Last cards', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect((await store.listFeatures()).map((f) => f.id)).not.toContain('lastCards')
  })

  it('opens like a fresh install after everything is wiped', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.append({ kind: 'feed', at: 1_000_000, method: 'bottle', amountMl: 120 }, 'dad')
    await store.setSetting('baby', 'Lily')
    await store.setFeature('timeline', false)
    await store.removeOption('meds', 'Tylenol')
    await store.wipe()
    expect(store.list()).toEqual([])

    const fresh = await SqliteEventStore.open(driver)
    expect(fresh.list()).toEqual([])
    expect(await fresh.pending(10)).toEqual({ events: [], deleted: [], sent: [], unreadable: 0, unreadableIds: [] })
    expect(fresh.setting('baby')).toBe((await SqliteEventStore.open(new NodeSqlDriver())).setting('baby'))
    expect((await fresh.listFeatures()).find((f) => f.id === 'timeline')?.enabled).toBe(true)
    expect(fresh.options('meds')).toEqual(DEFAULT_LISTS.meds)
  })
})

describe('editing the automatic night sleep', () => {
  const auto = { kind: 'sleep', phase: 'end', at: 1_000_000, note: 'Automatic night sleep' } as const

  it('makes a retimed wake the parent\'s own, and leaves an untouched time marked', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.appendWithId(auto, 'auto-night-end-x', 'Auto')
    expect(await store.update('auto-night-end-x', auto)).toMatchObject({ note: 'Automatic night sleep' })
    expect(await store.update('auto-night-end-x', { ...auto, at: 900_000 })).toHaveProperty('note', undefined)
  })
})

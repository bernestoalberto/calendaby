import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { CHOICE_ICONS, parseChoiceRow, resolveChoices } from './choices'
import type { UiChoiceDbRow } from './choices.model'
import { DEFAULT_UI_CHOICES } from './choices.seed'
import { SqliteEventStore } from './store'

const EDITED_LABEL = 'Naps'
const ALL_ON = (): boolean => true
const ALL_OFF = (): boolean => false
const SEED_FILTER_VALUES = ['all', 'sleep', 'feed', 'diaper', 'med', 'activity']
const SEED_MAP_HOURS = ['0', '6', '12', '18', '24']

const row = (over: Partial<UiChoiceDbRow>): UiChoiceDbRow => ({
  grp: 'timelineFilter',
  value: 'sleep',
  label: 'Sleep',
  hint: '',
  icon: 'moon',
  features: '',
  sort: 10,
  enabled: 1,
  ...over,
})

describe('choice rules', () => {
  it('keeps a valid timeline filter row and splits its features', () => {
    expect(parseChoiceRow(row({ value: 'activity', icon: 'face', features: 'activities,pumping' }))).toMatchObject({
      group: 'timelineFilter',
      value: 'activity',
      icon: 'face',
      features: ['activities', 'pumping'],
      enabled: true,
    })
  })

  it('trims spaces around each feature id', () => {
    expect(parseChoiceRow(row({ value: 'activity', features: 'activities, pumping ,' }))?.features).toEqual(['activities', 'pumping'])
  })

  it('drops a timeline filter value that is not a TimelineFilter', () => {
    expect(parseChoiceRow(row({ value: 'bath' }))).toBeUndefined()
  })

  it('drops corrupt rows: unknown group, empty label, bad enabled', () => {
    expect(parseChoiceRow(row({ grp: 'nope' }))).toBeUndefined()
    expect(parseChoiceRow(row({ label: '' }))).toBeUndefined()
    expect(parseChoiceRow(row({ enabled: 7 }))).toBeUndefined()
  })

  it('accepts mapScale integer hours 0 to 24 only', () => {
    for (const value of ['0', '6', '24']) expect(parseChoiceRow(row({ grp: 'mapScale', value, icon: '' }))).toBeDefined()
    for (const value of ['', 'x', '25', '-1', '6.5', '1e1']) expect(parseChoiceRow(row({ grp: 'mapScale', value, icon: '' }))).toBeUndefined()
  })

  it('drops an unknown icon id but keeps the row', () => {
    const parsed = parseChoiceRow(row({ icon: 'rocket' }))
    expect(parsed).toBeDefined()
    expect(parsed?.icon).toBeUndefined()
  })

  it('lists the icon ids the UI maps', () => {
    expect([...CHOICE_ICONS].sort((a, b) => a.localeCompare(b))).toEqual([
      'bottle',
      'breast',
      'clock',
      'diaper',
      'face',
      'list',
      'moon',
      'note',
      'pill',
      'pump',
      'ruler',
      'spark',
      'today',
    ])
  })

  it('uses the seed rows when a group has no enabled valid row, before the feature filter', () => {
    const stored = [parseChoiceRow(row({ enabled: 0 }))].flatMap((c) => c ?? [])
    const values = resolveChoices('timelineFilter', stored, ALL_OFF).map((c) => c.value)
    expect(values).toEqual(['all', 'sleep', 'feed', 'diaper', 'med'])
  })

  it('applies features as any-of, empty meaning always', () => {
    const stored = [row({ value: 'all', label: 'All', icon: '' }), row({ value: 'activity', features: 'activities,pumping' })].flatMap(
      (r) => parseChoiceRow(r) ?? [],
    )
    expect(resolveChoices('timelineFilter', stored, (f) => f === 'pumping').map((c) => c.value)).toEqual(['all', 'activity'])
    expect(resolveChoices('timelineFilter', stored, ALL_OFF).map((c) => c.value)).toEqual(['all'])
  })

  it('restores the all filter from the seed when disabled, exempt from features', () => {
    const stored = [row({ value: 'all', label: 'Everything', features: 'x', enabled: 0 }), row({ value: 'sleep', sort: 20 })].flatMap(
      (r) => parseChoiceRow(r) ?? [],
    )
    const result = resolveChoices('timelineFilter', stored, ALL_OFF)
    expect(result.map((c) => [c.value, c.label])).toEqual([
      ['all', 'All Events'],
      ['sleep', 'Sleep'],
    ])
  })
})

describe('choice storage', () => {
  it('plants the uiChoices-v1 seed with only the two groups', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    expect(store.choices('timelineFilter', ALL_ON).map((c) => c.value)).toEqual(SEED_FILTER_VALUES)
    expect(store.choices('mapScale').map((c) => c.value)).toEqual(SEED_MAP_HOURS)
    expect(store.choices('mapScale').map((c) => c.label)).toEqual(['12a', '6a', '12p', '6p', '12a'])
    expect(new Set(DEFAULT_UI_CHOICES.map((c) => c.grp))).toEqual(new Set(['timelineFilter', 'mapScale']))
  })

  it('returns copies, so a caller cannot change memory', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const first = store.choices('timelineFilter', ALL_ON)
    first[1].label = 'changed'
    first[5].features.push('x')
    expect(store.choices('timelineFilter', ALL_ON)[1].label).toBe('Sleep')
    expect(store.choices('timelineFilter', ALL_ON)[5].features).toEqual(['activities', 'pumping'])
  })

  it('falls back to the seed in memory without writing when every stored row is bad', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec("UPDATE ui_choice SET value = 'bad' || value WHERE grp = 'mapScale'")
    const store = await SqliteEventStore.open(db)
    expect(store.choices('mapScale').map((c) => c.value)).toEqual(SEED_MAP_HOURS)
    const rows = await db.query<{ n: number }>("SELECT COUNT(*) AS n FROM ui_choice WHERE grp = 'mapScale' AND value LIKE 'bad%'")
    expect(rows).toEqual([{ n: SEED_MAP_HOURS.length }])
  })

  it('wipe() clears the choices in memory', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.wipe()
    expect(store.choices('mapScale')).toEqual([])
  })

  it('keeps an edited label across a reopen', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec(`UPDATE ui_choice SET label = '${EDITED_LABEL}' WHERE grp = 'timelineFilter' AND value = 'sleep'`)
    const store = await SqliteEventStore.open(db)
    expect(store.choices('timelineFilter', ALL_ON).find((c) => c.value === 'sleep')?.label).toBe(EDITED_LABEL)
  })
})

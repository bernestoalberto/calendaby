import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { SqliteEventStore } from '../domain/store'
import { ChoicesContext, storeChoicesReader } from './choicesContext'
import { Timeline } from './Timeline'

// A .ts file because node:sqlite types are only checked outside the app build.
const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const DB_LABEL = 'Naps from the database'
const noop = () => undefined
const OFF = () => false

describe('choices from the database', () => {
  it('a label changed in ui_choice reaches the rendered Timeline after a reopen', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec(`UPDATE ui_choice SET label = '${DB_LABEL}' WHERE grp = 'timelineFilter' AND value = 'sleep'`)
    const store = await SqliteEventStore.open(db)
    const timeline = createElement(Timeline, {
      events: [],
      now: NOW,
      schedule: DEFAULT_SCHEDULE,
      unit: 'ml',
      baby: 'Sam',
      activityTypes: [],
      on: OFF,
      issues: [],
      onDelete: noop,
      onEdit: noop,
    })
    const html = renderToStaticMarkup(createElement(ChoicesContext, { value: storeChoicesReader(store) }, timeline))
    expect(html).toContain(DB_LABEL)
    expect(html).not.toContain('> Sleep<')
  })
})

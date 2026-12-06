import { describe, expect, it } from 'vitest'
import { createLocalSemanticRanker, routeOfflineAgent } from './semanticRouter'
import type { OfflineAgentContext } from './semanticRouter.model'
import { GUIDES } from '../knowledge/guidance'
import { DEFAULT_RED_FLAGS } from '../knowledge/red-flags.seed'

function makeContext(): OfflineAgentContext {
  const now = new Date(2026, 11, 6, 12, 0).getTime()
  return {
    corpus: { guides: GUIDES, redFlags: DEFAULT_RED_FLAGS, milestones: [] },
    ageWeeks: 16,
    ageMonths: 4,
    now,
    baby: 'Mia',
    unit: 'oz',
    day: { feeds: 3, feedMl: 360, changes: 4, wet: 3, dirty: 1, naps: 1, sleepMinutes: 240, daySleepMinutes: 90, nightSleepMinutes: 150, tummyMinutes: 15, pumpMl: 0 },
    forecast: { nextNapAt: now + 45 * 60_000, kind: 'nap', basis: 'own', wakeWindowMin: 105 },
    outlook: { items: [] },
    brief: { headline: 'All good', lines: ['Last fed 11:00 AM', 'Last nap 9:30 AM'] },
    growth: [{ measure: 'weight', label: 'Weight', text: '14.2 lb', at: now, rank: '60th percentile' }],
  }
}

describe('semanticRouter', () => {
  it('ranks semantically similar candidates higher', async () => {
    const ranker = createLocalSemanticRanker()
    const scores = await ranker.rank('baby sleeping on back', ['Always place baby on their back to sleep.', 'Introduce solids around 6 months.'])
    expect(scores[0]).toBeGreaterThan(scores[1])
  })

  it('routes nap/sleep prediction queries locally', async () => {
    const res = await routeOfflineAgent('when will baby sleep next?', makeContext())
    expect(res.intent).toBe('predictions')
    expect(res.text).toContain('Next nap')
  })

  it('routes today totals/summary queries locally', async () => {
    const res = await routeOfflineAgent('how much milk did she drink today?', makeContext())
    expect(res.intent).toBe('summary')
    expect(res.text).toContain("Mia's day so far")
  })

  it('routes safety questions to offline safety guidance first', async () => {
    const res = await routeOfflineAgent('baby has a high fever and trouble breathing', makeContext())
    expect(res.intent).toBe('safety')
  })

  it('routes growth queries to local growth readings', async () => {
    const res = await routeOfflineAgent('what is her weight percentile?', makeContext())
    expect(res.intent).toBe('growth')
    expect(res.text).toContain('14.2 lb')
  })
})

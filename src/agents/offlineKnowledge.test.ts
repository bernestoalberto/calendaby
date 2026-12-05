import { describe, expect, it } from 'vitest'
import { CHECKUPS } from '../knowledge/checkups.js'
import { GUIDES } from '../knowledge/guidance.js'
import { DEFAULT_MILESTONES } from '../knowledge/milestones.js'
import { DEFAULT_RED_FLAGS } from '../knowledge/red-flags.seed.js'
import type { LocalModelPort } from './localModel.model.js'
import { answerOffline } from './offlineKnowledge.js'

const CORPUS = {
  guides: GUIDES,
  redFlags: DEFAULT_RED_FLAGS,
  milestones: DEFAULT_MILESTONES,
  checkupSchedule: CHECKUPS.us,
}

describe('answerOffline', () => {
  it('prioritizes red-flag safety and dosing refusals with citations', async () => {
    const fever = await answerOffline('how much tylenol dose for fever', CORPUS, 8, 2)
    expect(fever.matched).toBe(true)
    expect(fever.text).toContain('cannot give medicine doses')
    expect(fever.text).toContain('Sources:')
  })

  it('answers baby-care questions from guidance_entry filtered by age', async () => {
    const res = await answerOffline('how many hours of sleep does a newborn need', CORPUS, 6, 1)
    expect(res.matched).toBe(true)
    expect(res.text).toContain('14 to 17 hours')
    expect(res.text).toContain('Sources:')
  })

  it('answers checkup questions from checkupSchedule', async () => {
    const res = await answerOffline('what vaccines are at the 2 months checkup', CORPUS, 7, 1)
    expect(res.matched).toBe(true)
    expect(res.text).toContain('2 months checkup')
    expect(res.text).toContain('DTaP')
  })

  it('falls back to APP_GUIDE for how-to navigation questions', async () => {
    const res = await answerOffline('how do I rearrange cards on today screen', CORPUS, 12, 3)
    expect(res.matched).toBe(true)
    expect(res.text).toContain('Rearrange cards')
    expect(res.text).toContain('Where: Bottom bar > Today')
  })

  it('supports optional LocalModelPort semantic reranking', async () => {
    const model: LocalModelPort = {
      rank: async (_query, candidates) => candidates.map((c) => (c.includes('on their back') ? 1 : 0)),
    }
    const res = await answerOffline('sleep position safety', CORPUS, 6, 1, model)
    expect(res.matched).toBe(true)
    expect(res.text).toContain('on their back')
  })

  it('returns matched=false when no offline knowledge applies', async () => {
    const res = await answerOffline('xyzzyx unknown query', CORPUS, 12, 3)
    expect(res.matched).toBe(false)
    expect(res.text).toBe('')
  })
})

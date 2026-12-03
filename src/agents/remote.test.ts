import { describe, expect, it, vi } from 'vitest'
import { AgentRequest, HybridCaptureAgent, isoWithOffset, type AgentResponse } from './remote'

const now = new Date(2026, 9, 22, 16, 10)

describe('HybridCaptureAgent', () => {
  it('does not call the agent when the rules understand everything', async () => {
    const call = vi.fn()
    const res = await new HybridCaptureAgent(call).capture('fed 120 ml, wet diaper', now)
    expect(call).not.toHaveBeenCalled()
    expect(res.drafts).toHaveLength(2)
  })

  it('sends only the leftovers and merges what comes back', async () => {
    const reply: AgentResponse = {
      reply: 'Logged a note.',
      drafts: [{ kind: 'note', at: now.getTime(), note: 'Grandma visited' }],
      questions: [],
    }
    const call = vi.fn().mockResolvedValue(reply)
    const res = await new HybridCaptureAgent(call).capture('fed 120 ml, grandma visited', now)
    expect(call).toHaveBeenCalledWith({ mode: 'capture', prompt: 'grandma visited', now: isoWithOffset(now) })
    expect(res).toEqual({
      drafts: [{ kind: 'feed', at: now.getTime(), method: 'bottle', amountMl: 120, side: undefined }, reply.drafts[0]],
      unsure: [],
    })
  })

  it('falls back to the rules result when the agent fails', async () => {
    const call = vi.fn().mockRejectedValue(new Error('offline'))
    const res = await new HybridCaptureAgent(call).capture('grandma visited', now)
    expect(res).toEqual({ drafts: [], unsure: ['grandma visited'] })
  })
})

describe('isoWithOffset', () => {
  it('keeps local wall time and appends the offset', () => {
    expect(isoWithOffset(now)).toMatch(/^2026-10-22T16:10:00[+-]\d{2}:\d{2}$/)
  })
})

describe('AgentRequest schedule validation', () => {
  const base = { mode: 'chat' as const, prompt: 'When is the next nap?', now: '2026-10-22T16:10:00-04:00' }

  it('accepts a request omitting schedule', () => {
    const res = AgentRequest.safeParse(base)
    expect(res.success).toBe(true)
    if (res.success) expect(res.data.schedule).toBeUndefined()
  })

  it('accepts valid full and partial schedules, including blank wakeWindows and napLength', () => {
    const full = AgentRequest.safeParse({
      ...base,
      schedule: { dayStart: '06:30', nightStart: '19:30', wakeWindows: '90,120,150,180', napLength: '60' },
    })
    expect(full.success).toBe(true)
    if (full.success) {
      expect(full.data.schedule).toEqual({
        dayStart: '06:30',
        nightStart: '19:30',
        wakeWindows: '90,120,150,180',
        napLength: '60',
      })
    }

    const partial = AgentRequest.safeParse({
      ...base,
      schedule: { nightStart: '19:30', wakeWindows: '', napLength: '' },
    })
    expect(partial.success).toBe(true)
    if (partial.success) {
      expect(partial.data.schedule).toEqual({ nightStart: '19:30', wakeWindows: '', napLength: '' })
    }

    const sparse = AgentRequest.safeParse({
      ...base,
      schedule: { wakeWindows: '90,,150,' },
    })
    expect(sparse.success).toBe(true)
    if (sparse.success) expect(sparse.data.schedule).toEqual({ wakeWindows: '90,,150,' })
  })

  it.each([
    ['dayStart missing leading zero', { dayStart: '7:00' }],
    ['dayStart out of range', { dayStart: '25:00' }],
    ['napLength below minimum', { napLength: '5' }],
    ['wakeWindows slot below minimum', { wakeWindows: '10,20,30,40' }],
    ['wakeWindows wrong slot count', { wakeWindows: '90,120' }],
  ])('rejects invalid schedule: %s', (_label, schedule) => {
    expect(AgentRequest.safeParse({ ...base, schedule }).success).toBe(false)
  })
})

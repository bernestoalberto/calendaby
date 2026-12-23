import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AgentRequest,
  backendTimeoutFor,
  callBackend,
  HybridCaptureAgent,
  isoWithOffset,
  setAgentTokenSource,
  type AgentResponse,
} from './remote'

const now = new Date(2026, 9, 22, 16, 10)

describe('HybridCaptureAgent', () => {
  it('does not call the agent when the rules understand everything', async () => {
    const call = vi.fn()
    const res = await new HybridCaptureAgent(call).capture('fed 120 ml, wet diaper', now)
    expect(call).not.toHaveBeenCalled()
    expect(res.drafts).toHaveLength(2)
  })

  it('keeps a course the rules understood when the rest goes to the agent', async () => {
    const call = vi.fn().mockResolvedValue({ reply: '', drafts: [], questions: [] })
    const res = await new HybridCaptureAgent(call).capture('started amoxicillin for 10 days twice daily, grandma visited', now)
    expect(res.courses).toEqual([{ name: 'Amoxicillin', days: 10, perDay: 2, note: '' }])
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

describe('callBackend timeouts', () => {
  const TEST_TIMEOUT_MS = 20
  const never = () => new Promise<never>(() => undefined)

  afterEach(() => setAgentTokenSource(undefined))

  it('rejects when the fetch never resolves', async () => {
    const fetchImpl = vi.fn(never) as unknown as typeof fetch
    await expect(callBackend('pullChanges', {}, fetchImpl, TEST_TIMEOUT_MS)).rejects.toThrow()
  })

  it('rejects without sending when the token never arrives', async () => {
    setAgentTokenSource(never)
    const fetchImpl = vi.fn() as unknown as typeof fetch
    await expect(callBackend('pullChanges', {}, fetchImpl, TEST_TIMEOUT_MS)).rejects.toThrow()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('rejects when the body never finishes', async () => {
    const res = { ok: true, status: 200, json: never } as unknown as Response
    const fetchImpl = vi.fn().mockResolvedValue(res) as unknown as typeof fetch
    await expect(callBackend('pullChanges', {}, fetchImpl, TEST_TIMEOUT_MS)).rejects.toThrow()
  })

  it('times out on an iOS 15 WebView, which has no AbortSignal.timeout, and clears its timer when done', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      throw new TypeError('AbortSignal.timeout is not a function')
    })
    const clear = vi.spyOn(globalThis, 'clearTimeout')
    const fetchImpl = vi.fn(never) as unknown as typeof fetch
    await expect(callBackend('pullChanges', {}, fetchImpl, TEST_TIMEOUT_MS)).rejects.toThrow()
    const ok = { ok: true, status: 200, json: async () => ({ a: 1 }) } as unknown as Response
    clear.mockClear()
    await expect(callBackend('pullChanges', {}, vi.fn().mockResolvedValue(ok) as unknown as typeof fetch)).resolves.toEqual({ a: 1 })
    expect(clear).toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('opts in to partial acceptance on a push, through the query an older server ignores', async () => {
    const ok = { ok: true, status: 200, json: async () => ({}) } as unknown as Response
    const fetchImpl = vi.fn().mockResolvedValue(ok)
    await callBackend('pushChanges', {}, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/backend/pushChanges?partial=1')
  })

  it('asks for every appointment, not only the baby rows', async () => {
    const ok = { ok: true, status: 200, json: () => Promise.resolve([]) } as unknown as Response
    const fetchImpl = vi.fn().mockResolvedValue(ok)
    await callBackend('listAppointments', {}, fetchImpl as unknown as typeof fetch)
    expect(fetchImpl.mock.calls[0][0]).toBe('/api/backend/listAppointments?everyone=1')
  })

  it('gives the Gmail import a longer limit than a sync call', () => {
    expect(backendTimeoutFor('importAppointments')).toBeGreaterThan(backendTimeoutFor('pullChanges'))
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

  it('accepts up to 30 trackers and rejects more than 30', () => {
    const tracker = (i: number) => ({ id: `t-${i}`, label: `Tracker ${i}`, measure: 'count' as const })
    expect(AgentRequest.safeParse({ ...base, trackers: Array.from({ length: 30 }, (_, i) => tracker(i)) }).success).toBe(true)
    expect(AgentRequest.safeParse({ ...base, trackers: Array.from({ length: 31 }, (_, i) => tracker(i)) }).success).toBe(false)
  })
})

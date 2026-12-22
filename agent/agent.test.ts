import { MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { openDb } from '../backend/db'
import type { AgentRequest } from '../src/agents/remote'
import { runAgent, Session } from './agent'

const now = new Date('2026-10-22T16:10:00-04:00')

describe('Session', () => {
  it('records valid events as epoch ms drafts', () => {
    const s = new Session(now)
    const out = s.recordEvents([{ kind: 'feed', at: '2026-10-22T15:00:00-04:00', method: 'bottle', amountMl: 120 }])
    expect(out).toBe('Recorded 1 event(s).')
    expect(s.drafts).toEqual([
      { kind: 'feed', at: Date.parse('2026-10-22T15:00:00-04:00'), method: 'bottle', amountMl: 120 },
    ])
  })

  it('rejects invalid and future events so the model can retry', () => {
    const s = new Session(now)
    expect(s.recordEvents([{ kind: 'feed', at: '2026-10-22T15:00:00-04:00', method: 'cup' }])).toMatch(/^Rejected/)
    expect(s.recordEvents([{ kind: 'note', at: '2026-10-22T18:00:00-04:00', note: 'later' }])).toMatch(/future/)
    expect(s.drafts).toEqual([])
  })

  it('asks each question once', () => {
    const s = new Session(now)
    s.askParent('Bottle or breast?')
    s.askParent('Bottle or breast?')
    expect(s.questions).toEqual(['Bottle or breast?'])
  })
})

describe('runAgent', () => {
  it('puts a red flag and the baby age at the top of the chat prompt', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: {
        content: [{ type: 'text', text: 'Call your pediatrician now.' }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage: { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } },
        warnings: [],
      },
    })
    const req = { mode: 'chat', prompt: 'My 3 week old has a fever of 38.5', now: '2026-10-24T12:00:00-04:00', birth: '2026-10-03' } as const
    await runAgent(req, openDb(':memory:'), model)
    const system = JSON.stringify(model.doGenerateCalls[0].prompt[0])
    expect(system).toContain('Possible red flag')
    expect(system).toContain('3 weeks old')
  })
})

describe('one warm server, two families', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const list = { content: [{ type: 'tool-call' as const, toolCallId: 'l1', toolName: 'listEvents', input: '{"hours":24}' }], finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' }, usage, warnings: [] }
  const stop = { content: [{ type: 'text' as const, text: 'ok' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }
  const note = (id: string, text: string) => ({ id, kind: 'note' as const, at: now.getTime() - 3_600_000, loggedBy: 'dad', note: text })
  const req: AgentRequest = { mode: 'chat', prompt: 'What happened today?', now: '2026-10-22T16:10:00-04:00' }

  it('never shows one request the events another request sent', async () => {
    const db = openDb(':memory:')
    await runAgent({ ...req, events: [note('a1', 'first family only')] }, db, new MockLanguageModelV4({ doGenerate: stop }))
    const model = new MockLanguageModelV4({ doGenerate: [list, stop] })
    await runAgent({ ...req, events: [note('b1', 'second family only')] }, db, model)
    const seen = JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))
    expect(seen).toContain('second family only')
    expect(seen).not.toContain('first family only')
  })
})

describe('getGrowth', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const call = { content: [{ type: 'tool-call' as const, toolCallId: 'g1', toolName: 'getGrowth', input: '{}' }], finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' }, usage, warnings: [] }
  const done = { content: [{ type: 'text' as const, text: 'ok' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }

  it('hands the model the entered readings with WHO percentiles, and nothing it was not given', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [call, done] })
    const measure = { id: 'm1', kind: 'measure' as const, at: Date.parse('2026-03-03T12:00:00Z'), loggedBy: 'dad', weightG: 4471 }
    const req: AgentRequest = { mode: 'chat', prompt: 'How is her weight?', now: '2026-03-10T12:00:00+00:00', birth: '2026-02-01', sex: 'boy', measures: [measure] }
    await runAgent(req, openDb(':memory:'), model)
    const result = JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))
    expect(result).toContain('4.47')
    expect(result).toContain('WHO growth standards')
    expect(result).not.toContain('\\"length\\"')
  })

  it('says percentiles are unavailable when the sex is not set', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [call, done] })
    const measure = { id: 'm1', kind: 'measure' as const, at: Date.parse('2026-03-03T12:00:00Z'), loggedBy: 'dad', weightG: 4471 }
    await runAgent({ mode: 'chat', prompt: 'How is her weight?', now: '2026-03-10T12:00:00+00:00', birth: '2026-02-01', measures: [measure] }, openDb(':memory:'), model)
    expect(JSON.stringify(model.doGenerateCalls[1].prompt)).toContain('not available')
  })
})

describe('getVaccines', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const stop = { content: [{ type: 'text' as const, text: 'ok' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }
  const call = { content: [{ type: 'tool-call' as const, toolCallId: 't1', toolName: 'getVaccines', input: '{}' }], finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' }, usage, warnings: [] }
  const req: AgentRequest = {
    mode: 'chat',
    prompt: 'Is she up to date on her shots?',
    now: '2026-11-05T12:00:00+00:00',
    birth: '2026-08-25',
    vaccines: [{ id: 'v1', kind: 'vaccine', at: Date.parse('2026-10-28T12:00:00Z'), loggedBy: 'mom', vaccineId: 'dtap', label: 'DTaP', dose: 1, place: 'Dr Lee', lot: 'AB1', note: 'fussy' }],
  }

  it('returns only the recorded doses and the cited schedule for the age, never place, lot or notes', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [call, stop] })
    await runAgent(req, openDb(':memory:'), model)
    const tool = JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))
    expect(tool).toContain('DTaP')
    expect(tool).toContain('2026-10-28')
    expect(tool).toContain('listedForAge')
    expect(tool).not.toMatch(/Dr Lee|AB1|fussy/)
  })

  it('is a chat tool only, and the chat prompt forbids saying a vaccine is due or late', async () => {
    const model = new MockLanguageModelV4({ doGenerate: stop })
    await runAgent(req, openDb(':memory:'), model)
    expect((model.doGenerateCalls[0].tools ?? []).map((t) => t.name)).toContain('getVaccines')
    expect(JSON.stringify(model.doGenerateCalls[0].prompt)).toMatch(/never say a vaccine is due/i)
    const insights = new MockLanguageModelV4({ doGenerate: stop })
    await runAgent({ ...req, mode: 'insights', prompt: 'insights' }, openDb(':memory:'), insights)
    expect((insights.doGenerateCalls[0].tools ?? []).map((t) => t.name)).not.toContain('getVaccines')
  })
})

describe('insights mode', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const stop = { content: [{ type: 'text' as const, text: 'done' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }
  const calling = (toolName: string, input: unknown) => ({
    content: [{ type: 'tool-call' as const, toolCallId: `t-${toolName}`, toolName, input: JSON.stringify(input) }],
    finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' },
    usage,
    warnings: [],
  })
  const req: AgentRequest = {
    mode: 'insights',
    prompt: 'insights',
    now: '2026-10-29T12:00:00+00:00',
    birth: '2026-04-20',
    marks: [{ id: 'k1', kind: 'milestone', at: Date.parse('2026-10-28T12:00:00Z'), loggedBy: 'dad', milestoneId: '6-movement-1', state: 'not_yet', text: 'Rolls from tummy to back' }],
  }

  it('returns the cards that pass the rules and drops the rest', async () => {
    const cards = {
      cards: [
        { topic: 'milestones', title: 'Rolling is not here yet', body: 'Rolling from tummy to back is marked not yet. Worth raising at the next checkup.', sources: ['cdcMilestones'] },
        { topic: 'growth', title: 'Looks underweight', body: 'She is underweight.', sources: ['whoGrowth'] },
      ],
    }
    const model = new MockLanguageModelV4({ doGenerate: [calling('publish_insights', cards), stop] })
    const res = await runAgent(req, openDb(':memory:'), model)
    expect(res.insights).toHaveLength(1)
    expect(res.insights?.[0]).toMatchObject({ topic: 'milestones', title: 'Rolling is not here yet' })
    expect(res.insights?.[0].sources[0].url).toContain('cdc.gov')
  })

  it('gives the model only the baby\'s own milestone answers and no logging tools', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('getMilestones', {}), stop] })
    await runAgent(req, openDb(':memory:'), model)
    const tool = JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))
    expect(tool).toContain('Rolls from tummy to back')
    expect(tool).toContain('forAgeMonths')
    const names = (model.doGenerateCalls[0].tools ?? []).map((t) => t.name)
    expect(names).toContain('publish_insights')
    expect(names).not.toContain('record_events')
  })

  it('has no insights when the model publishes nothing valid, and no insights field in other modes', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('publish_insights', { cards: [{ topic: 'growth', title: 'x', body: 'y', sources: [] }] }), stop] })
    expect((await runAgent(req, openDb(':memory:'), model)).insights).toEqual([])
    const chat = new MockLanguageModelV4({ doGenerate: stop })
    expect((await runAgent({ ...req, mode: 'chat', prompt: 'hi' }, openDb(':memory:'), chat)).insights).toBeUndefined()
  })
})

describe('schedule and timezone shift in getPredictions and getOutlook', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const stop = { content: [{ type: 'text' as const, text: 'ok' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }
  const calling = (toolName: string, input: unknown = {}) => ({
    content: [{ type: 'tool-call' as const, toolCallId: `t-${toolName}`, toolName, input: JSON.stringify(input) }],
    finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' },
    usage,
    warnings: [],
  })

  function toolOutput(model: MockLanguageModelV4): unknown {
    const msg = model.doGenerateCalls[1].prompt.find((m) => m.role === 'tool')
    if (!msg || !Array.isArray(msg.content)) throw new Error('Expected tool message')
    const part = msg.content[0] as { output?: { type?: string; value?: unknown } }
    return part.output?.value
  }

  const sleep = (id: string, iso: string, phase: 'start' | 'end') => ({
    id,
    kind: 'sleep' as const,
    at: Date.parse(iso),
    loggedBy: 'dad',
    phase,
  })
  const feed = (id: string, iso: string) => ({
    id,
    kind: 'feed' as const,
    at: Date.parse(iso),
    loggedBy: 'dad',
    method: 'bottle' as const,
    amountMl: 120,
  })
  const diaper = (id: string, iso: string) => ({
    id,
    kind: 'diaper' as const,
    at: Date.parse(iso),
    loggedBy: 'dad',
    contents: 'wet' as const,
  })

  it('classifies a -08:00 daytime nap crossing UTC midnight under the parent calendar day', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('getPredictions'), stop] })
    const req: AgentRequest = {
      mode: 'chat',
      prompt: 'How did naps go today?',
      now: '2026-10-22T18:00:00-08:00',
      events: [
        sleep('s1', '2026-10-22T16:00:00-08:00', 'start'),
        sleep('s2', '2026-10-22T17:00:00-08:00', 'end'),
      ],
    }
    await runAgent(req, openDb(':memory:'), model)
    const out = toolOutput(model) as {
      sevenDayStats: Array<{ day: string; dayMin: number; nightMin: number; naps: number }>
    }
    const today = out.sevenDayStats.at(-1)
    expect(today).toMatchObject({ day: '2026-10-22', dayMin: 60, nightMin: 0, naps: 1 })
  })

  it('applies a custom nightStart in +05:30 so evening sleep lands in nightMin', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('getPredictions'), stop] })
    const req: AgentRequest = {
      mode: 'chat',
      prompt: 'How did sleep go tonight?',
      now: '2026-10-22T20:30:00+05:30',
      schedule: { dayStart: '07:00', nightStart: '19:30' },
      events: [
        sleep('s1', '2026-10-22T19:30:00+05:30', 'start'),
        sleep('s2', '2026-10-22T20:00:00+05:30', 'end'),
      ],
    }
    await runAgent(req, openDb(':memory:'), model)
    const out = toolOutput(model) as {
      sevenDayStats: Array<{ day: string; dayMin: number; nightMin: number; naps: number }>
    }
    const today = out.sevenDayStats.at(-1)
    expect(today).toMatchObject({ day: '2026-10-22', nightMin: 30, dayMin: 0, naps: 0 })
  })

  it('uses parent-set wakeWindows and napLength with no wake-window history and returns unshifted parent-local times', async () => {
    const events = [
      sleep('n1s', '2026-10-20T19:30:00-08:00', 'start'),
      sleep('n1e', '2026-10-21T06:30:00-08:00', 'end'),
      sleep('n2s', '2026-10-21T19:30:00-08:00', 'start'),
      sleep('n2e', '2026-10-22T07:30:00-08:00', 'end'),
      feed('f1', '2026-10-22T02:00:00-08:00'),
      feed('f2', '2026-10-22T05:00:00-08:00'),
      feed('f3', '2026-10-22T08:00:00-08:00'),
      diaper('d1', '2026-10-22T03:00:00-08:00'),
      diaper('d2', '2026-10-22T05:30:00-08:00'),
      diaper('d3', '2026-10-22T08:00:00-08:00'),
    ]
    const baseReq: AgentRequest = {
      mode: 'chat',
      prompt: 'When is the next nap?',
      now: '2026-10-22T08:00:00-08:00',
      schedule: { dayStart: '07:00', nightStart: '19:00', wakeWindows: '90,120,150,180', napLength: '45' },
      events,
    }

    const predModel = new MockLanguageModelV4({ doGenerate: [calling('getPredictions'), stop] })
    await runAgent(baseReq, openDb(':memory:'), predModel)
    const pred = toolOutput(predModel) as {
      sleep: {
        wakeWindowMin?: number
        awakeSince?: string
        nextNapAt?: string
        usualNapMin?: number
        usualBedtimeAt?: string
        kind?: string
        basis?: string
      }
      feed?: { lastFeedAt: string; nextFeedAt: string }
      diaper?: { lastDiaperAt: string; nextCheckAt: string }
    }
    expect(pred.sleep).toMatchObject({
      wakeWindowMin: 90,
      awakeSince: '2026-10-22T07:30:00-08:00',
      nextNapAt: '2026-10-22T09:00:00-08:00',
      usualNapMin: 45,
      usualBedtimeAt: '2026-10-22T19:30:00-08:00',
      kind: 'nap',
      basis: 'set',
    })
    expect(pred.feed).toMatchObject({
      lastFeedAt: '2026-10-22T08:00:00-08:00',
      nextFeedAt: '2026-10-22T11:00:00-08:00',
    })
    expect(pred.diaper).toMatchObject({
      lastDiaperAt: '2026-10-22T08:00:00-08:00',
      nextCheckAt: '2026-10-22T10:30:00-08:00',
    })

    const outModel = new MockLanguageModelV4({ doGenerate: [calling('getOutlook'), stop] })
    await runAgent(baseReq, openDb(':memory:'), outModel)
    const out = toolOutput(outModel) as {
      items: Array<{ id: string; from: string; to: string; basis: string; note: string }>
      tonight?: { bedtimeFrom?: string; bedtimeTo?: string }
    }
    expect(out.items.find((i) => i.id === 'nap')).toMatchObject({
      from: '2026-10-22T09:00:00-08:00',
      to: '2026-10-22T09:00:00-08:00',
      basis: 'set',
      note: 'Your window',
    })
    expect(out.items.find((i) => i.id === 'feed')).toMatchObject({
      from: '2026-10-22T11:00:00-08:00',
      to: '2026-10-22T11:00:00-08:00',
    })
    expect(out.tonight).toMatchObject({
      bedtimeFrom: '2026-10-22T19:30:00-08:00',
      bedtimeTo: '2026-10-22T19:30:00-08:00',
    })
  })

  it('uses parent-set napLength for expectedWakeAt and wake outlook item in +05:30 with no nap history', async () => {
    const req: AgentRequest = {
      mode: 'chat',
      prompt: 'When will baby wake up?',
      now: '2026-10-22T10:20:00+05:30',
      schedule: { napLength: '45' },
      events: [sleep('s1', '2026-10-22T10:00:00+05:30', 'start')],
    }

    const predModel = new MockLanguageModelV4({ doGenerate: [calling('getPredictions'), stop] })
    await runAgent(req, openDb(':memory:'), predModel)
    const pred = toolOutput(predModel) as { sleep: { expectedWakeAt?: string; usualNapMin?: number } }
    expect(pred.sleep).toMatchObject({
      usualNapMin: 45,
      expectedWakeAt: '2026-10-22T10:45:00+05:30',
    })

    const outModel = new MockLanguageModelV4({ doGenerate: [calling('getOutlook'), stop] })
    await runAgent(req, openDb(':memory:'), outModel)
    const out = toolOutput(outModel) as {
      items: Array<{ id: string; from: string; to: string; basis: string; note: string }>
    }
    expect(out.items.find((i) => i.id === 'wake')).toMatchObject({
      from: '2026-10-22T10:45:00+05:30',
      to: '2026-10-22T10:45:00+05:30',
      basis: 'set',
      note: 'Your window',
    })
  })

  it('formats times cleanly without throwing when req.now ends in Z', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('listEvents', { hours: 24 }), stop] })
    const req: AgentRequest = {
      mode: 'chat',
      prompt: 'What happened today?',
      now: '2026-10-22T16:10:00Z',
      events: [feed('f1', '2026-10-22T15:00:00Z')],
    }
    await runAgent(req, openDb(':memory:'), model)
    const events = toolOutput(model) as Array<{ id: string; at: string }>
    expect(events).toHaveLength(1)
    expect(events[0].at).toBe('2026-10-22T15:00:00Z')
  })

  it('returns an open action when the model calls open_screen', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('open_screen', { tab: 'profile', sheet: 'whatsNew' }), stop] })
    const req: AgentRequest = {
      mode: 'chat',
      prompt: 'Open profile and show what is new',
      now: '2026-10-22T16:10:00-04:00',
    }
    const res = await runAgent(req, openDb(':memory:'), model)
    expect(res.open).toEqual({ tab: 'profile', sheet: 'whatsNew' })
  })
})

describe('getMedCourses and getTemperatures', () => {
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 1, text: 1, reasoning: undefined } }
  const calling = (toolName: string) => ({ content: [{ type: 'tool-call' as const, toolCallId: 'c1', toolName, input: '{}' }], finishReason: { unified: 'tool-calls' as const, raw: 'tool-calls' }, usage, warnings: [] })
  const stop = { content: [{ type: 'text' as const, text: 'Day 3 of 10.' }], finishReason: { unified: 'stop' as const, raw: 'stop' }, usage, warnings: [] }
  const base = { mode: 'chat', now: '2026-10-22T16:10:00-04:00' } as const
  const toolResults = (model: MockLanguageModelV4) => JSON.stringify(model.doGenerateCalls[1].prompt.filter((m) => m.role === 'tool'))

  it('answers which day of the antibiotic it is from getMedCourses', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('getMedCourses'), stop] })
    const courses = [{ name: 'Amoxicillin', dayText: 'Day 3 of 10', nextAt: Date.parse('2026-10-22T20:00:00-04:00'), note: 'with food' }]
    const res = await runAgent({ ...base, prompt: 'What day of the antibiotic are we on?', courses }, openDb(':memory:'), model)
    expect(toolResults(model)).toContain('Day 3 of 10')
    expect(toolResults(model)).toContain('20:00')
    expect(res.reply).toBe('Day 3 of 10.')
  })

  it('lists temperature readings from getTemperatures and nothing else', async () => {
    const model = new MockLanguageModelV4({ doGenerate: [calling('getTemperatures'), stop] })
    const reading = { id: 't1', kind: 'track' as const, at: now.getTime() - 3_600_000, loggedBy: 'dad', trackerId: 'temperature', label: 'Temperature', measure: 'number' as const, value: 100.4, unit: '°F' }
    const other = { ...reading, id: 't2', trackerId: 'books', label: 'Books', value: 7 }
    await runAgent({ ...base, prompt: 'What was the temperature?', events: [reading, other] }, openDb(':memory:'), model)
    expect(toolResults(model)).toContain('100.4')
    expect(toolResults(model)).not.toContain('Books')
  })
})

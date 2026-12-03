import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { DomainPack } from '../core/pack.model.ts'
import { parsePack } from '../core/validate.ts'
import { createInMemoryStore } from '../memory/in-memory-store.ts'
import { createOpenAiCompatAdapter } from './adapters/openai-compat.ts'
import { createStubAdapter } from './adapters/stub.ts'
import { runWorkflow } from './engine.ts'

async function loadBusinessPack(): Promise<DomainPack> {
  const path = fileURLToPath(new URL('../../../packs/examples/business-ops/pack.json', import.meta.url))
  const parsed = parsePack(JSON.parse(await readFile(path, 'utf8')))
  assert.equal(parsed.ok, true)
  return parsed.pack
}

describe('runtime engine', () => {
  it('runs the business-ops pack, self-corrects blocking findings, records cross-goal lessons, and recalls them in a later goal', async () => {
    const pack = await loadBusinessPack()
    const memory = createInMemoryStore(pack)
    let legalCalls = 0
    const seenSystemPrompts: { goal: string; agent: string; system: string }[] = []
    let activeGoal = '20261203-acme'

    const model = createStubAdapter((req) => {
      seenSystemPrompts.push({ goal: activeGoal, agent: req.agentId, system: req.messages[0].content })
      if (req.agentId === 'proposal-drafter') {
        const isFix = req.messages[1].content.includes('Fix these blocking findings')
        return { text: isFix ? 'Proposal v2 with 12-month liability cap and 35% margin.' : 'Proposal v1 (missing liability cap).' }
      }
      if (req.agentId === 'legal-reviewer') {
        legalCalls++
        if (legalCalls === 1) {
          return {
            text: JSON.stringify({
              approved: false,
              findings: [
                {
                  id: 'L1',
                  blocking: true,
                  summary: 'Missing liability cap clause.',
                  lesson: 'Always include a 12-month liability cap in commercial proposals.',
                },
              ],
            }),
          }
        }
        return { text: JSON.stringify({ approved: true, findings: [] }) }
      }
      return { text: JSON.stringify({ approved: true, findings: [] }) }
    })

    const run1 = await runWorkflow({
      pack,
      workflowId: 'client-proposal',
      goalId: '20261203-acme',
      input: 'Draft a $40,000 analytics proposal for Acme Corp.',
      model,
      memory,
      gateHandler: async () => ({ approved: true }),
    })

    assert.equal(run1.ok, true)
    assert.equal(run1.status, 'completed')
    assert.equal(run1.lessonsRecorded, 1)
    assert.equal(run1.stages[1].rounds, 2)

    // Run 2 on a brand-new goal: the drafter must automatically receive the cross-goal lesson from Run 1.
    activeGoal = '20261204-globex'
    const run2 = await runWorkflow({
      pack,
      workflowId: 'client-proposal',
      goalId: '20261204-globex',
      input: 'Draft a $30,000 commercial proposal for Globex.',
      model,
      memory,
      gateHandler: async () => ({ approved: true }),
    })

    assert.equal(run2.ok, true)
    const globexDrafterPrompt = seenSystemPrompts.find((p) => p.goal === '20261204-globex' && p.agent === 'proposal-drafter')
    assert.ok(globexDrafterPrompt)
    assert.match(globexDrafterPrompt.system, /Always include a 12-month liability cap/)
  })

  it('escalates after maxRounds when blocking findings remain unresolved', async () => {
    const pack = await loadBusinessPack()
    const memory = createInMemoryStore(pack)
    const model = createStubAdapter((req) => {
      if (req.agentId === 'legal-reviewer') {
        return {
          text: JSON.stringify({
            approved: false,
            findings: [{ id: 'L1', blocking: true, summary: 'Still missing cap.' }],
          }),
        }
      }
      if (req.agentId === 'finance-reviewer') return { text: JSON.stringify({ approved: true, findings: [] }) }
      return { text: 'Draft without cap.' }
    })

    const report = await runWorkflow({
      pack,
      workflowId: 'client-proposal',
      goalId: '20261203-escalate',
      input: 'Draft proposal.',
      model,
      memory,
      gateHandler: async () => ({ approved: true }),
    })

    assert.equal(report.ok, false)
    assert.equal(report.status, 'escalated')
    assert.equal(report.stages.at(-1)?.rounds, 2)
  })

  it('stops cleanly when an owner gate denies approval', async () => {
    const pack = await loadBusinessPack()
    const memory = createInMemoryStore(pack)
    const model = createStubAdapter((req) =>
      req.agentId === 'proposal-drafter' ? { text: 'Clean draft.' } : { text: JSON.stringify({ approved: true, findings: [] }) },
    )

    const report = await runWorkflow({
      pack,
      workflowId: 'client-proposal',
      goalId: '20261203-deny',
      input: 'Draft proposal.',
      model,
      memory,
      gateHandler: async () => ({ approved: false, note: 'Hold until Q1 budget.' }),
    })

    assert.equal(report.ok, false)
    assert.equal(report.status, 'denied')
    assert.equal(report.stages.at(-1)?.error, 'Hold until Q1 budget.')
  })

  it('calls OpenAI-compatible endpoints cleanly through createOpenAiCompatAdapter', async () => {
    let capturedUrl = ''
    let capturedModel = ''
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(url)
      const body = JSON.parse(String(init?.body)) as { model: string }
      capturedModel = body.model
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch

    const adapter = createOpenAiCompatAdapter({
      baseUrl: 'http://127.0.0.1:11434/v1/',
      models: { fast: 'llama3.2', balanced: 'qwen2.5', reasoning: 'deepseek-r1' },
      fetchFn: fakeFetch,
    })
    const res = await adapter.complete({
      agentId: 'drafter',
      tier: 'reasoning',
      messages: [{ role: 'user', content: 'hi' }],
      signal: new AbortController().signal,
    })
    assert.equal(capturedUrl, 'http://127.0.0.1:11434/v1/chat/completions')
    assert.equal(capturedModel, 'deepseek-r1')
    assert.equal(res.text, 'ok')
    assert.deepEqual(res.usage, { inputTokens: 10, outputTokens: 5 })
  })
})

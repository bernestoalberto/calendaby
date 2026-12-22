import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { beforeEach, describe, expect, it } from 'vitest'
import { openShared, type SharedStore } from './household.js'
import { handleVoiceMcp, voiceServer } from './voiceMcp.js'

// 3:30 PM in New York (UTC-5 in December).
const NOW = new Date('2026-12-22T20:30:00Z')

let store: SharedStore
let household: string
let client: Client

beforeEach(async () => {
  store = await openShared({ url: ':memory:' })
  household = await store.ensureHousehold('dad', 'Ernesto')
  await store.syncSettings(household, [{ key: 'timeZone', value: 'America/New_York', onlyIfMissing: false }])
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await voiceServer(store, { userId: 'dad', source: 'gemini' }, () => NOW).connect(serverSide)
  client = new Client({ name: 'test', version: '1' })
  await client.connect(clientSide)
})

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args })
  return (result.content as { text: string }[])[0]?.text
}

describe('voice MCP tools', () => {
  it('offers the four voice tools with instructions', async () => {
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name)).toEqual(['log_baby_event', 'undo_last_entry', 'get_today_summary', 'get_upcoming_predictions'])
    expect(client.getInstructions()).toContain('not a doctor')
  })

  it('logs, answers and undoes through the tools', async () => {
    expect(await call('log_baby_event', { text: 'wet diaper' })).toBe('Logged a wet diaper at 3:30 PM.')
    expect(await call('get_today_summary')).toContain('1 wet diaper')
    expect(await call('undo_last_entry')).toBe('Removed a wet diaper at 3:30 PM.')
    expect((await store.changesSince(household, 0)).changes.map((c) => c.deleted)).toEqual([true])
  })

  it('refuses an empty sentence', async () => {
    const result = await client.callTool({ name: 'log_baby_event', arguments: { text: '  ' } })
    expect(result.isError).toBe(true)
  })
})

describe('MCP over HTTP', () => {
  it('answers a stateless tools/list request with JSON', async () => {
    const response = await handleVoiceMcp(
      new Request('http://localhost/api/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      }),
      store,
      { userId: 'dad', source: 'gemini' },
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as { result: { tools: unknown[] } }
    expect(body.result.tools).toHaveLength(4)
  })
})

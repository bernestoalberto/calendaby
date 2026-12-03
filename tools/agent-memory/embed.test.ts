import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createEmbed } from './embed.ts'

const vector = Array.from({ length: 768 }, () => 0.5)
const reply = (body: unknown, status = 200) => async () => new Response(JSON.stringify(body), { status })

describe('createEmbed', () => {
  for (const [purpose, prefix] of [['query', 'task: search result | query: '], ['document', 'title: none | text: ']] as const) {
    it(`adds the ${purpose} prefix and forbids truncation`, async () => {
      const sent: unknown[] = []
      const embed = createEmbed(async (url, init) => {
        sent.push(url, JSON.parse(String(init?.body)))
        return new Response(JSON.stringify({ embeddings: [vector] }))
      })
      assert.deepEqual(await embed('nap', purpose), vector)
      assert.deepEqual(sent, ['http://127.0.0.1:11434/api/embed', { model: 'embeddinggemma', input: `${prefix}nap`, truncate: false }])
    })
  }

  for (const [label, stub] of [
    ['a wrong length', reply({ embeddings: [[1, 2]] })],
    ['an error status', reply({ embeddings: [vector] }, 400)],
    ['an unexpected shape', reply({})],
    ['a network failure', async () => Promise.reject(new Error('offline'))],
  ] as const) {
    it(`fails on ${label}`, async () => {
      await assert.rejects(createEmbed(stub)('nap', 'query'))
    })
  }
})

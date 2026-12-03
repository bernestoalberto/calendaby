import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { describe, it } from 'node:test'
import { readBody, run } from './cli.ts'
import type { CliIo, OpenDb } from './memory.model.ts'
import { BEGIN_SQL, INSERT_ENTRY_SQL, ROLLBACK_SQL } from './queries.sql.ts'

const who = ['--agent', 'planner', '--goal', '20261202-memory']
const note = ['remember', ...who, '--kind', 'note']
const url = 'postgres://u:hunter2@host/db'
const variables = ['MASTER', 'AUTHOR', 'REVIEWER', 'TESTER'].map((login) => `CALENDABY_MEMORY_DB_URL_${login}`)
const allUrls: Record<string, string> = Object.fromEntries(variables.map((name) => [name, `${url}/${name}`]))
const body = (text: string) => readBody(Readable.from([Buffer.from(text)]))

function io(over: Partial<CliIo> = {}): CliIo {
  return {
    env: allUrls,
    readBody: async () => 'text',
    openDb: () => assert.fail('connected'),
    embed: async () => Array<number>(768).fill(0),
    ...over,
  }
}

function fakeOpen(calls: string[], failOn?: string): () => Promise<OpenDb> {
  return async () => ({
    query: async (sql) => {
      calls.push(sql)
      if (sql === failOn) throw Object.assign(new Error(url), { code: '42501' })
      return { rows: [{ id: '7' }], rowCount: 1 }
    },
    close: async () => {
      calls.push('close')
    },
  })
}

describe('stdin reader', () => {
  it('strips a BOM and one trailing newline, keeping quotes, CRLF and non-ASCII', async () => {
    const text = `"double" 'single' $d \`tick\`\r\ncafé 36.6 °C 赤ちゃん`
    assert.equal(await body(`﻿${text}\r\n`), text)
    assert.equal(await body('a\n\n'), 'a\n')
    assert.equal(await body(''), '')
  })

  it('joins a character split across chunks', async () => {
    const bytes = Buffer.from('é\n')
    assert.equal(await readBody(Readable.from([bytes.subarray(0, 1), bytes.subarray(1)])), 'é')
  })
})

describe('usage errors and refusals', () => {
  for (const [label, argv, text] of [
    ['no command', [], 'text'],
    ['an unknown command', ['forget', ...who], 'text'],
    ['an unknown option', [...note, '--force'], 'text'],
    ['a stray argument', [...note, 'extra'], 'text'],
    ['an option another command owns', ['recall', ...who, '--kind', 'note'], 'text'],
    ['an unknown agent', ['remember', '--agent', 'intruder', '--goal', '20261202-memory', '--kind', 'note'], 'text'],
    ['a bad limit', ['recall', ...who, '--limit', 'many'], 'text'],
    ['a forbidden kind', ['remember', ...who, '--kind', 'decision'], 'text'],
    ['an empty body', note, ''],
    ['a secret body', note, url],
    ['health with options', ['health', '--agent', 'master'], 'text'],
  ] as const) {
    it(`exits 2 for ${label} before connecting, even with no variable`, async () => {
      for (const env of [allUrls, {}]) {
        const result = await run(argv, io({ env, readBody: async () => text, embed: () => assert.fail('embedded') }))
        assert.equal(result.code, 2)
        assert.match(result.output, /Nothing was stored\.$/)
        assert.ok(!result.output.includes('hunter2'))
      }
    })
  }
})

describe('commands and failures', () => {
  it('stores and closes the connection', async () => {
    const calls: string[] = []
    assert.deepEqual(await run(note, io({ openDb: fakeOpen(calls) })), { code: 0, output: 'Stored.' })
    assert.deepEqual(calls, [INSERT_ENTRY_SQL, 'close'])
  })

  it('says nothing was stored when the connection fails', async () => {
    const openDb = async () => {
      throw Object.assign(new Error(url), { code: 'ECONNREFUSED' })
    }
    assert.deepEqual(await run(note, io({ openDb })), {
      code: 0,
      output: 'MEMORY UNAVAILABLE: database not reachable. Carry on and say so in your report. Nothing was stored.',
    })
    const recalled = await run(['recall', ...who], io({ openDb }))
    assert.equal(recalled.output, 'MEMORY UNAVAILABLE: database not reachable. Carry on and say so in your report.')
    assert.equal((await run(['health'], io({ openDb }))).code, 1)
  })

  it('uses only the variable for the caller login, with no fallback', async () => {
    const opened: string[][] = []
    const openDb = async (target: string, agent: string) => {
      opened.push([target, agent])
      return fakeOpen([])()
    }
    await run(note, io({ openDb }))
    assert.deepEqual(opened, [[allUrls.CALENDABY_MEMORY_DB_URL_AUTHOR, 'planner']])
    const env = { ...allUrls, CALENDABY_MEMORY_DB_URL: url, CALENDABY_MEMORY_DB_URL_AUTHOR: undefined }
    const result = await run(note, io({ env }))
    assert.match(result.output, /^MEMORY UNAVAILABLE: CALENDABY_MEMORY_DB_URL_AUTHOR is not set\..*Nothing was stored\.$/)
  })

  it('says not permitted when a policy refuses the insert', async () => {
    const result = await run(note, io({ openDb: fakeOpen([], INSERT_ENTRY_SQL) }))
    assert.equal(result.output, 'MEMORY UNAVAILABLE: not permitted. Carry on and say so in your report. Nothing was stored.')
  })

  it('checks health for four logins, each with a rolled back insert its policy allows', async () => {
    const calls: string[] = []
    const rows: unknown[][] = []
    const agents: string[] = []
    const openDb = async (_url: string, agent: string) => {
      agents.push(agent)
      const db = await fakeOpen(calls)()
      return {
        ...db,
        query: async (sql: string, params: readonly unknown[]) => {
          if (sql === INSERT_ENTRY_SQL) rows.push([params[2], params[3], params[7]])
          return db.query(sql, params)
        },
      }
    }
    assert.equal((await run(['health'], io({ openDb }))).code, 0)
    assert.deepEqual(agents, ['master', 'planner', 'plan-reviewer', 'lint-checker'])
    assert.deepEqual(rows, [['spec', 'master', null], ['note', 'planner', 1], ['note', 'plan-reviewer', 1], ['note', 'lint-checker', 1]])
    assert.deepEqual(calls, Array(4).fill([BEGIN_SQL, INSERT_ENTRY_SQL, ROLLBACK_SQL, 'close']).flat())
  })

  it('fails health when a variable, an insert or the embedding length is wrong', async () => {
    const missing = await run(['health'], io({ env: { ...allUrls, CALENDABY_MEMORY_DB_URL_TESTER: undefined }, openDb: fakeOpen([]) }))
    assert.equal(missing.code, 1)
    assert.match(missing.output, /CALENDABY_MEMORY_DB_URL_TESTER is not set/)
    const denied = await run(['health'], io({ openDb: fakeOpen([], INSERT_ENTRY_SQL) }))
    assert.equal(denied.code, 1)
    assert.match(denied.output, /not permitted/)
    const short = await run(['health'], io({ openDb: fakeOpen([]), embed: async () => [1] }))
    assert.equal(short.code, 1)
    assert.match(short.output, /embed/)
  })
})
describe('the process', () => {
  const cli = join(import.meta.dirname, 'cli.ts')
  const env = { ...process.env }
  for (const name of variables) delete env[name]
  const start = (script: string, args: string[], cwd: string) => spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8', input: 'text' })
  const inTemp = (check: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), 'memory-cli-'))
    try {
      check(dir)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('reports a missing variable and ignores .env.local', () => {
    inTemp((dir) => {
      writeFileSync(join(dir, '.env.local'), `CALENDABY_MEMORY_DB_URL_AUTHOR=${url}\n`)
      const result = start(cli, ['recall', ...who], dir)
      assert.equal(result.status, 0)
      assert.match(result.stdout, /^MEMORY UNAVAILABLE: CALENDABY_MEMORY_DB_URL_AUTHOR is not set\./)
      assert.equal(start(cli, ['health'], dir).status, 1)
      assert.equal(start(cli, ['forget'], dir).status, 2)
    })
  })

  it('reports missing packages', () => {
    inTemp((dir) => {
      for (const file of readdirSync(import.meta.dirname)) {
        if (file.endsWith('.ts') || file === 'package.json') copyFileSync(join(import.meta.dirname, file), join(dir, file))
      }
      const result = start(join(dir, 'cli.ts'), note, dir)
      assert.equal(result.status, 0)
      assert.match(result.stdout, /run npm ci in tools\/agent-memory.*Nothing was stored\./)
      assert.equal(start(join(dir, 'cli.ts'), ['health'], dir).status, 1)
    })
  })
})

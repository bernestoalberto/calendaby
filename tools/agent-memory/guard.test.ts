import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { guardBody } from './guard.ts'

// Samples are assembled from parts so secret scanners do not flag this file.
const secrets: Record<string, string> = {
  'database URL': ['postgresql:/', '/user:pw@127.0.0.1:5439/db'].join(''),
  'libsql URL': ['libsql:/', '/example.turso.io'].join(''),
  'sk- key': ['sk', 'or-v1-0123456789abcdef0123'].join('-'),
  'Clerk key': ['sk', 'live', '0123456789abcdefghij'].join('_'),
  'AWS key id': 'AKIA' + 'ABCDEFGHIJKLMNOP',
  'GitHub token': 'ghp_' + 'a1'.repeat(18),
  'Google key': 'AIza' + 'a'.repeat(35),
  'private key block': ['-----BEGIN RSA', 'PRIVATE KEY-----'].join(' '),
  'bearer token': 'Authorization: Bearer ' + 'abc123.'.repeat(4),
  'bare JWT': 'TURSO_AUTH_TOKEN=' + ['eyJhbGciOiJFZERTQSJ9', 'eyJpYXQiOjE3MDB9', 'c2lnbmF0dXJl'].join('.'),
  'driver URL': ['postgresql+psycopg2:/', '/db.internal/app'].join(''),
  'URL with a password': ['https://user:hunter2', 'localhost:8080/x'].join('@'),
  'webhook secret': 'whsec_' + 'a1'.repeat(16),
  'Google client secret': 'GOCSPX-' + 'a1'.repeat(14),
  'Google access token': 'ya29.' + 'a1'.repeat(20),
  'AWS session key id': 'ASIA' + 'ABCDEFGHIJKLMNOP',
  'npm token': 'npm_' + 'a1'.repeat(18),
  'password assignment': ['password', 'hunter2'].join('='),
  'prefixed password assignment': ['POSTGRES_PASSWORD', '"hunter2"'].join('='),
  'email address': ['someone', 'example.com'].join('@'),
}

describe('guard', () => {
  for (const [label, secret] of Object.entries(secrets)) {
    it(`refuses a ${label} without echoing it`, () => {
      const result = guardBody('note', `before ${secret} after`)
      assert.equal(result.ok, false)
      assert.equal(JSON.stringify(result).includes(secret), false)
    })
  }

  it('accepts ordinary development text', () => {
    const text = 'Task-based access: @types/node, pg@8.23.1, node:test, the bearer token rule, CALENDABY_MEMORY_DB_URL.'
    assert.deepEqual(guardBody('note', text), { ok: true })
  })

  for (const text of [
    'icon@2x.png',
    'react@19.0.0-rc.abc',
    'git@github.com:org/repo',
    'uses Bearer token-verification in api',
    'Bearer authorization/authentication',
    'set it to a postgres://... placeholder',
  ]) {
    it(`accepts ${text}`, () => {
      assert.deepEqual(guardBody('note', text), { ok: true })
    })
  }

  // A non-BMP character is two UTF-16 units but one code point.
  for (const [kind, cap] of [['note', 6000], ['finding', 6000], ['handoff', 2000]] as const) {
    it(`caps a ${kind} at ${cap} code points`, () => {
      assert.equal(guardBody(kind, '\u{1F476}'.repeat(cap)).ok, true)
      assert.equal(guardBody(kind, '\u{1F476}'.repeat(cap + 1)).ok, false)
    })
  }
})

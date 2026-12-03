import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ExpireInput, RecallInput, RememberInput } from './memory.model.ts'

const note = { agent: 'planner', goal: '20261202-memory', kind: 'note', body: 'text' }
const handoff = { ...note, kind: 'handoff', to: 'code-reviewer' }

describe('remember input', () => {
  it('accepts a note and an addressed handoff', () => {
    assert.equal(RememberInput.safeParse(note).success, true)
    assert.equal(RememberInput.safeParse(handoff).success, true)
  })

  it('refuses an unknown agent', () => {
    assert.equal(RememberInput.safeParse({ ...note, agent: 'intruder' }).success, false)
  })

  it('refuses an unknown addressee', () => {
    assert.equal(RememberInput.safeParse({ ...handoff, to: 'intruder' }).success, false)
  })

  it('refuses a handoff without --to', () => {
    assert.equal(RememberInput.safeParse({ ...handoff, to: undefined }).success, false)
  })

  it('refuses --to on anything but a handoff', () => {
    assert.equal(RememberInput.safeParse({ ...note, to: 'code-reviewer' }).success, false)
  })
})

describe('free text fields', () => {
  const bad = ['two\nlines', 'a@b', '[x]', '(x)', 'Upper', 'has space', 'a'.repeat(65)]

  it('holds goal to YYYYMMDD-slug in every input', () => {
    for (const goal of [...bad, 'memory', ...bad.map((value) => '20261202-' + value), '20261202-memory\n']) {
      assert.equal(RememberInput.safeParse({ ...note, goal }).success, false, goal)
      assert.equal(RecallInput.safeParse({ agent: 'planner', goal }).success, false, goal)
      assert.equal(ExpireInput.safeParse({ agent: 'master', goal }).success, false, goal)
    }
  })

  it('holds task to a slug', () => {
    assert.equal(RememberInput.safeParse({ ...note, task: 'slice-3' }).success, true)
    for (const task of [...bad, 'slice-3\n']) assert.equal(RememberInput.safeParse({ ...note, task }).success, false, task)
  })

  it('refuses a whitespace-only body', () => {
    assert.equal(RememberInput.safeParse({ ...note, body: ' \r\n\t ' }).success, false)
  })
})

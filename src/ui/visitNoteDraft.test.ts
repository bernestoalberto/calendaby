import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { appendPhrase, blankDraft, draftForVisit, draftFromNote, isDirty, listVisitNotes, noteLimit, toNoteDraft, VISIT_NOTE_MAX_CHARS } from './visitNoteDraft'

const plain: BabyEvent = { id: 'p', kind: 'note', at: 5, loggedBy: 'dad', note: 'plain note' }
const older: BabyEvent = { id: 'a', kind: 'note', at: 10, loggedBy: 'dad', note: 'weight fine', visit: { title: 'Checkup' } }
const newer: BabyEvent = { id: 'b', kind: 'note', at: 20, loggedBy: 'mom', note: 'next shots', visit: { appointmentId: 'x1', title: 'Shots' } }

describe('listVisitNotes', () => {
  it('keeps only visit notes, newest first', () => {
    expect(listVisitNotes([older, plain, newer]).map((n) => n.id)).toEqual(['b', 'a'])
  })
})

describe('appendPhrase', () => {
  it('appends a spoken phrase with one space', () => {
    expect(appendPhrase('Asked about rash', 'doctor said cream')).toBe('Asked about rash doctor said cream')
  })
  it('starts an empty box with the phrase', () => {
    expect(appendPhrase('', 'hello')).toBe('hello')
  })
  it('never passes the limit', () => {
    const long = 'a'.repeat(VISIT_NOTE_MAX_CHARS - 2)
    expect(appendPhrase(long, 'more words')).toHaveLength(VISIT_NOTE_MAX_CHARS)
  })
})

describe('drafts', () => {
  it('links a doctor visit and copies its title', () => {
    expect(draftForVisit({ id: 'x1', title: 'Shots' })).toEqual({ text: '', visit: { appointmentId: 'x1', title: 'Shots' } })
  })
  it('a blank draft has an empty visit link', () => {
    expect(blankDraft()).toEqual({ text: '', visit: {} })
  })
  it('edits an existing note', () => {
    expect(draftFromNote(newer as never)).toEqual({ id: 'b', text: 'next shots', visit: { appointmentId: 'x1', title: 'Shots' } })
  })
  it('turns a draft into a note event, trimmed', () => {
    expect(toNoteDraft({ text: '  hi  ', visit: { title: 'Shots' } }, 99)).toEqual({ kind: 'note', at: 99, note: 'hi', visit: { title: 'Shots' } })
  })
  it('an edit keeps the original child, time and other fields', () => {
    const kid = { ...newer, childId: 'kid2' } as never
    expect(toNoteDraft({ id: 'b', text: 'changed', visit: { title: 'Shots' } }, 99, kid)).toEqual({
      kind: 'note',
      at: 20,
      childId: 'kid2',
      note: 'changed',
      visit: { title: 'Shots' },
    })
  })
  it('never cuts existing long text on edit', () => {
    const long = 'b'.repeat(VISIT_NOTE_MAX_CHARS + 10)
    expect(toNoteDraft({ id: 'b', text: long, visit: {} }, 1, newer as never)?.note).toHaveLength(VISIT_NOTE_MAX_CHARS + 10)
    expect(appendPhrase(long, 'x')).toBe(long)
    expect(noteLimit(long)).toBe(long.length)
  })
  it('a draft is dirty when its text differs from what is saved', () => {
    const notes = listVisitNotes([newer])
    expect(isDirty(null, notes)).toBe(false)
    expect(isDirty({ text: '', visit: {} }, notes)).toBe(false)
    expect(isDirty({ text: 'typed', visit: {} }, notes)).toBe(true)
    expect(isDirty({ id: 'b', text: 'next shots', visit: {} }, notes)).toBe(false)
    expect(isDirty({ id: 'b', text: 'next shots!', visit: {} }, notes)).toBe(true)
  })
  it('refuses an empty note', () => {
    expect(toNoteDraft({ text: '   ', visit: {} }, 99)).toBeUndefined()
  })
})

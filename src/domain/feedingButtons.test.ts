import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { allowedLogTab, breastfeedingTab, feedButtons, feedingShown, startingLogTab } from './feedingButtons'

const base = { loggedBy: 'Dad' }
const nursed = (at: number): BabyEvent => ({ ...base, id: `n${at}`, kind: 'feed', method: 'breast', at })
const bottle = (at: number): BabyEvent => ({ ...base, id: `b${at}`, kind: 'feed', method: 'bottle', at })
const solids = (at: number): BabyEvent => ({ ...base, id: `s${at}`, kind: 'feed', method: 'solids', at })
const pumped = (at: number): BabyEvent => ({ ...base, id: `p${at}`, kind: 'pump', at })
const both = { nursing: true, pumping: true }

describe('the tab Log starts on', () => {
  it('is Bottle with no feed, and follows the last milk feed after that', () => {
    expect(startingLogTab([], both, {})).toBe('feed')
    expect(startingLogTab([bottle(1), nursed(2)], both, {})).toBe('breast')
    expect(startingLogTab([nursed(1), bottle(2)], both, {})).toBe('feed')
  })

  it('looks past solids and pumps', () => {
    expect(startingLogTab([nursed(1), solids(2), pumped(3)], both, {})).toBe('breast')
  })

  it('is where a running timer is, the later one when both run', () => {
    expect(startingLogTab([bottle(1)], both, { pumping: 5 })).toBe('pump')
    expect(startingLogTab([bottle(1)], both, { nursing: 5 })).toBe('breast')
    expect(startingLogTab([], both, { nursing: 9, pumping: 5 })).toBe('breast')
    expect(startingLogTab([], both, { nursing: 5, pumping: 9 })).toBe('pump')
  })

  it('is Bottle for a family that nursed once and then turned Nursing off', () => {
    expect(startingLogTab([nursed(1)], { nursing: false, pumping: true }, {})).toBe('feed')
  })
})

describe('what the Breastfeeding tab opens on', () => {
  it('is Nursing until something is pumped', () => {
    expect(breastfeedingTab([], both, {})).toBe('breast')
    expect(breastfeedingTab([bottle(1)], both, {})).toBe('breast')
  })

  it('is whichever of nursing and pumping happened last', () => {
    expect(breastfeedingTab([pumped(1)], both, {})).toBe('pump')
    expect(breastfeedingTab([nursed(1), pumped(2)], both, {})).toBe('pump')
    expect(breastfeedingTab([pumped(1), nursed(2), bottle(3)], both, {})).toBe('breast')
  })

  it('is the running timer, whatever was logged', () => {
    expect(breastfeedingTab([pumped(9)], both, { nursing: 5 })).toBe('breast')
  })

  it('is the only one switched on', () => {
    expect(breastfeedingTab([nursed(9)], { nursing: false, pumping: true }, {})).toBe('pump')
    expect(breastfeedingTab([pumped(9)], { nursing: true, pumping: false }, {})).toBe('breast')
  })
})

describe('the buttons on Last Feed', () => {
  it('put the way of the last milk feed first', () => {
    expect(feedButtons([], true)).toEqual(['feed', 'breast'])
    expect(feedButtons([nursed(1), solids(2)], true)).toEqual(['breast', 'feed'])
    expect(feedButtons([nursed(1), bottle(2)], true)).toEqual(['feed', 'breast'])
  })

  it('leave nursing out when it is switched off', () => {
    expect(feedButtons([nursed(1)], false)).toEqual(['feed'])
  })
})

describe('what is shown', () => {
  it('keeps a switched-off method while its timer is running, so nothing is lost', () => {
    const off = { nursing: false, pumping: false }
    expect(feedingShown(off, {})).toEqual(off)
    expect(feedingShown(off, { nursing: 1 })).toEqual({ nursing: true, pumping: false })
    expect(feedingShown(off, { pumping: 1 })).toEqual({ nursing: false, pumping: true })
  })

  it('moves off a tab that is switched off', () => {
    expect(allowedLogTab('breast', { nursing: false, pumping: true })).toBe('pump')
    expect(allowedLogTab('breast', { nursing: false, pumping: false })).toBe('feed')
    expect(allowedLogTab('pump', { nursing: true, pumping: false })).toBe('breast')
    expect(allowedLogTab('pump', { nursing: false, pumping: false })).toBe('feed')
    expect(allowedLogTab('diaper', { nursing: false, pumping: false })).toBe('diaper')
  })
})

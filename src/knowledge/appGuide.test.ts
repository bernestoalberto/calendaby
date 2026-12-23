import { describe, expect, it } from 'vitest'
import { APP_GUIDE_TOPICS, findAppGuide } from './appGuide'
import { GEMINI_DISCONNECT, GEMINI_LIMITS, GEMINI_STEPS } from './geminiGuide'

describe('findAppGuide', () => {
  it('returns the requested topic with clear steps', () => {
    const res = findAppGuide('sharing')
    expect(res).toHaveLength(1)
    expect(res[0].where).toContain('Profile')
    expect(res[0].steps.join(' ')).toContain('invite')
  })

  it('matches by keyword when topic is omitted', () => {
    const res = findAppGuide(undefined, 'weekday color')
    expect(res.some((e) => e.topic === 'timeline')).toBe(true)
  })

  it('explains how to connect Gemini', () => {
    const [entry] = findAppGuide('gemini')
    expect(entry.where).toBe('Profile > Gemini')
    expect(entry.steps.join(' ')).toContain('Copy address')
    expect(entry.steps[0]).toMatch(/sign in.*turn on Gemini in Profile > Features/i)
    expect(entry.steps.slice(1)).toEqual([...GEMINI_STEPS, GEMINI_LIMITS, GEMINI_DISCONNECT])
  })

  it('lists all topics when neither topic nor query is given', () => {
    expect(findAppGuide()).toHaveLength(APP_GUIDE_TOPICS.length)
  })
})

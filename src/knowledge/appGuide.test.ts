import { describe, expect, it } from 'vitest'
import { APP_GUIDE_TOPICS, findAppGuide } from './appGuide'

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

  it('lists all topics when neither topic nor query is given', () => {
    expect(findAppGuide()).toHaveLength(APP_GUIDE_TOPICS.length)
  })
})

import { describe, expect, it } from 'vitest'
import { clerkPublishableKey } from './accountContext'

describe('clerkPublishableKey', () => {
  it('returns undefined on android even when a key is configured', () => {
    expect(clerkPublishableKey({ key: 'pk_test_123', platform: 'android' })).toBeUndefined()
  })

  it('returns the configured key on web and undefined when empty', () => {
    expect(clerkPublishableKey({ key: 'pk_test_123', platform: 'web' })).toBe('pk_test_123')
    expect(clerkPublishableKey({ key: '', platform: 'web' })).toBeUndefined()
    expect(clerkPublishableKey({ key: undefined, platform: 'web' })).toBeUndefined()
  })
})

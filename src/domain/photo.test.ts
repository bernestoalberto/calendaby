import { describe, expect, it } from 'vitest'
import { cropBounds, PhotoDataUrl, PhotoSetting } from './photo'

describe('photo validation and crop geometry', () => {
  it('centre-crops landscape and portrait dimensions to a square', () => {
    expect(cropBounds(800, 600)).toEqual({ sx: 100, sy: 0, size: 600 })
    expect(cropBounds(600, 800)).toEqual({ sx: 0, sy: 100, size: 600 })
    expect(cropBounds(256, 256)).toEqual({ sx: 0, sy: 0, size: 256 })
  })

  it('accepts a compact JPEG data URL and rejects non-JPEG or oversized strings', () => {
    const valid = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
    expect(PhotoDataUrl.safeParse(valid).success).toBe(true)
    expect(PhotoSetting.safeParse('').success).toBe(true)
    expect(PhotoDataUrl.safeParse('data:image/png;base64,abc').success).toBe(false)
    expect(PhotoDataUrl.safeParse('https://example.com/a.jpg').success).toBe(false)
    expect(PhotoDataUrl.safeParse(`data:image/jpeg;base64,${'A'.repeat(70_000)}`).success).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import {
  BACKGROUND_MAX_EDGE_PX,
  BACKGROUND_MAX_LENGTH,
  BackgroundPhotoDataUrl,
  backgroundFileProblem,
  fitWithin,
} from './photo'

const JPEG = 'data:image/jpeg;base64,'

describe('fitWithin', () => {
  it('shrinks the long edge to the cap and keeps the aspect ratio', () => {
    expect(fitWithin(4000, 3000, BACKGROUND_MAX_EDGE_PX)).toEqual({ width: 1280, height: 960 })
    expect(fitWithin(3000, 4000, BACKGROUND_MAX_EDGE_PX)).toEqual({ width: 960, height: 1280 })
  })

  it('never upscales a small image', () => {
    expect(fitWithin(640, 480, BACKGROUND_MAX_EDGE_PX)).toEqual({ width: 640, height: 480 })
  })

  it('keeps at least one pixel on a very thin image', () => {
    expect(fitWithin(100_000, 10, BACKGROUND_MAX_EDGE_PX)).toEqual({ width: 1280, height: 1 })
  })
})

describe('BackgroundPhotoDataUrl', () => {
  it('accepts a JPEG data URL up to the cap', () => {
    const fits = JPEG + 'A'.repeat(BACKGROUND_MAX_LENGTH - JPEG.length)
    expect(BackgroundPhotoDataUrl.safeParse(fits).success).toBe(true)
  })

  it('rejects one character over the cap, other formats and unsafe text', () => {
    expect(BackgroundPhotoDataUrl.safeParse(JPEG + 'A'.repeat(BACKGROUND_MAX_LENGTH)).success).toBe(false)
    expect(BackgroundPhotoDataUrl.safeParse('data:image/png;base64,AAAA').success).toBe(false)
    expect(BackgroundPhotoDataUrl.safeParse(`${JPEG}AA")`).success).toBe(false)
    expect(BackgroundPhotoDataUrl.safeParse('').success).toBe(false)
  })
})

describe('backgroundFileProblem', () => {
  it('names the problem with a non-image or empty file', () => {
    expect(backgroundFileProblem({ type: 'text/plain', size: 10 })).toMatch(/image/i)
    expect(backgroundFileProblem({ type: 'image/png', size: 0 })).toMatch(/empty/i)
    expect(backgroundFileProblem({ type: 'image/png', size: 10 })).toBeUndefined()
  })
})

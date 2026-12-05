import { describe, expect, it } from 'vitest'
import { DEFAULT_THEME } from '../domain/theme'
import { afterPhotoRemoved, afterPhotoSaved, photoButtonLabel, shownBackground } from './backgroundChoice'

const GINGHAM = { ...DEFAULT_THEME, background: 'gingham' as const }
const PHOTO = { ...DEFAULT_THEME, background: 'photo' as const }

describe('afterPhotoSaved', () => {
  it('switches the background to photo when the save worked', () => {
    expect(afterPhotoSaved(GINGHAM, { ok: true })).toEqual({ theme: PHOTO })
  })

  it('keeps the old theme and returns the reason when the save failed', () => {
    expect(afterPhotoSaved(GINGHAM, { ok: false, reason: 'Disk full' })).toEqual({ error: 'Disk full' })
  })
})

describe('afterPhotoRemoved', () => {
  it('falls back to gingham when the photo was the background', () => {
    expect(afterPhotoRemoved(PHOTO, { ok: true })).toEqual({ theme: GINGHAM })
  })

  it('leaves a plain background alone', () => {
    const plain = { ...DEFAULT_THEME, background: 'plain' as const }
    expect(afterPhotoRemoved(plain, { ok: true })).toEqual({ theme: plain })
  })

  it('keeps the theme and reports why when the photo could not be removed', () => {
    expect(afterPhotoRemoved(PHOTO, { ok: false, reason: 'Locked' })).toEqual({ error: 'Locked' })
  })
})

describe('photoButtonLabel', () => {
  it.each([
    [false, false, 'Upload photo'],
    [true, false, 'Change photo'],
    [true, true, 'Shrinking…'],
  ])('hasPhoto=%s busy=%s gives %s', (hasPhoto, busy, label) => {
    expect(photoButtonLabel(hasPhoto, busy)).toBe(label)
  })
})

describe('shownBackground', () => {
  it('shows Photo as chosen only when a usable photo is on the page', () => {
    expect(shownBackground('photo', true)).toBe('photo')
  })

  it('shows gingham, which is what the page draws, when Photo is chosen but no photo is usable', () => {
    expect(shownBackground('photo', false)).toBe('gingham')
  })

  it('leaves other choices alone', () => {
    expect(shownBackground('plain', false)).toBe('plain')
  })
})
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import type { TrackerColor, TrackerDef } from '../domain/trackerStore.model'
import { readableTextColor, trackerDotStyle } from './trackerDot'

const PALETTE: TrackerColor[] = [
  { id: 'sage', label: 'Sage', hex: '#2f5a47' },
  { id: 'oat', label: 'Oat', hex: '#f2e3c6' },
]
const TRACKERS = [{ id: 'tummy', icon: 'sun', color: 'sage' }, { id: 'bath', icon: 'spark', color: 'oat' }, { id: 'odd', icon: 'moon', color: 'missing' }] as TrackerDef[]
const track = (trackerId: string) => ({ id: 't1', kind: 'track', trackerId, label: 'Saved name', measure: 'done', value: 1, at: 0, loggedBy: 'Mum' }) as BabyEvent

describe('trackerDotStyle', () => {
  it('takes the colour hex from the palette table', () => {
    expect(trackerDotStyle(track('tummy'), TRACKERS, PALETTE)).toEqual({ icon: 'sun', background: '#2f5a47', color: '#ffffff' })
  })

  it('picks dark text on a light palette colour', () => {
    expect(trackerDotStyle(track('bath'), TRACKERS, PALETTE).color).toBe('#000000')
  })

  it('stays neutral when the colour id is not in the palette', () => {
    expect(trackerDotStyle(track('odd'), TRACKERS, PALETTE)).toEqual({ icon: 'moon' })
  })

  it('keeps a raw hex colour that is not a palette id', () => {
    const raw = [{ id: 'old', icon: 'sun', color: '#c88a36' }] as TrackerDef[]
    expect(trackerDotStyle(track('old'), raw, PALETTE)).toEqual({ icon: 'sun', background: '#c88a36', color: '#000000' })
  })

  it('stays neutral for a co-parent entry whose tracker has not synced (track)', () => {
    expect(trackerDotStyle(track('unsynced'), TRACKERS, PALETTE)).toEqual({ icon: undefined })
  })

  it('stays neutral for an activity whose tracker has not synced', () => {
    const activity = { id: 'a1', kind: 'activity', type: 'unsynced', at: 0, loggedBy: 'Mum' } as BabyEvent
    expect(trackerDotStyle(activity, undefined, PALETTE)).toEqual({ icon: undefined })
  })

  it('has no tracker style for built-in kinds', () => {
    expect(trackerDotStyle({ id: 'f', kind: 'diaper', at: 0, loggedBy: 'Dad' } as BabyEvent, TRACKERS, PALETTE)).toEqual({ icon: undefined })
  })
})

const SEEDS_FILE = new URL('../domain/seeds.ts', import.meta.url)
const SEEDED_HEX = /INTO tracker_color \(id, label, hex, sort\) VALUES \('[^']+', '[^']+', '(#[0-9a-f]{6})'/gi
const MIN_TEXT_CONTRAST = 4.5
const CONTRAST_OFFSET = 0.05

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + CONTRAST_OFFSET) / (lo + CONTRAST_OFFSET)
}

describe('seeded tracker palette', () => {
  it('reaches at least 4.5:1 (WCAG AA) with the picked text colour for every seeded colour', () => {
    const hexes = [...readFileSync(SEEDS_FILE, 'utf8').matchAll(SEEDED_HEX)].map((m) => m[1])
    expect(hexes.length).toBeGreaterThanOrEqual(6)
    for (const hex of hexes) {
      const text = readableTextColor(hex) ?? ''
      expect(contrast(hex, text), hex).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST)
    }
  })
})

describe('readableTextColor', () => {
  it('falls back to undefined for a malformed hex', () => {
    expect(readableTextColor('nope')).toBeUndefined()
  })
})

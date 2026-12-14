import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { MeasureTypeOption, TrackerColor, TrackerDef, TrackerIcon } from '../domain/trackerStore.model'
import { TrackersSheet } from './Trackers'

const TRACKERS: TrackerDef[] = [
  { id: 'tummy', label: 'Tummy time', measure: 'minutes', unit: 'min', icon: 'face', color: 'sage', quick: [3, 5, 10], goal: 30, alertMin: null, alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '', state: 'active', pinned: true, sort: 0, schedule: '' },
  { id: 'vitd', label: 'Vitamin D', measure: 'done', unit: '', icon: 'pill', color: 'lilac', quick: [], goal: null, alertMin: null, alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '', state: 'hidden', pinned: false, sort: 1, schedule: '' },
]
const ICONS: TrackerIcon[] = [{ id: 'face', label: 'Play' }, { id: 'pill', label: 'Health' }]
const COLORS: TrackerColor[] = [{ id: 'sage', label: 'Sage', hex: '#4d8b6f' }, { id: 'lilac', label: 'Lilac', hex: '#7c5cbf' }]
const MEASURES: MeasureTypeOption[] = [
  { id: 'minutes', label: 'Minutes', hint: 'Duration' },
  { id: 'done', label: 'Done', hint: 'Daily check' },
]

describe('TrackersSheet', () => {
  it('renders inside a native dialog with add form, edit fields, pin, and hide/restore', () => {
    const noop = () => undefined
    const asyncNoop = async () => undefined
    const html = renderToStaticMarkup(
      <TrackersSheet
        trackers={TRACKERS}
        icons={ICONS}
        colors={COLORS}
        measures={MEASURES}
        onCreate={asyncNoop}
        onUpdate={asyncNoop}
        onPin={asyncNoop}
        onClose={noop}
      />,
    )
    expect(html).toMatch(/^<dialog[^>]*class="sheet"/)
    expect(html).toContain('Manage trackers')
    expect(html).toContain('Tummy time')
    expect(html).toContain('Vitamin D')
    expect(html).toContain('Hide')
    expect(html).toContain('Delete')
    expect(html).toContain('Save')
    expect(html).toContain('Restore')
    expect(html).toContain('Add tracker')
  })
})

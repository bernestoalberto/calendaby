import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { DueRow } from '../state/trackerScheduleCard.model'
import { ScheduledCard } from './ScheduledCard'

const row = (kind: DueRow['kind'], label: string, clock: string): DueRow => ({
  key: `vit:default:${clock}`, trackerId: 'vit', label: `${label} ${clock}`, at: 1, clock, status: kind === 'next' ? 'upcoming' : kind, kind,
})

const ROWS = [row('missed', 'Vitamin D', '08:00'), row('due', 'Iron', '09:00'), row('next', 'Vitamin D', '20:00')]

/** Every element of a given type in a returned React tree, without rendering (no DOM in this suite). */
function findAll(node: ReactNode, type: string): ReactElement<{ onClick: () => void }>[] {
  if (!isValidElement<{ children?: ReactNode; onClick: () => void }>(node)) return Array.isArray(node) ? node.flatMap((n) => findAll(n, type)) : []
  const own = node.type === type ? [node] : []
  return [...own, ...findAll(node.props.children, type)]
}

describe('ScheduledCard', () => {
  it('lists each row with its label, clock and status wording, in order', () => {
    const html = renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)
    const items = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1].replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim())
    expect(items).toEqual(['Vitamin D 08:00 Missed', 'Iron 09:00 Due', 'Vitamin D 20:00 Next'])
    expect(html).toContain('<ol')
  })

  it('offers Skip on missed and due rows only, named by its own text plus the row label', () => {
    const html = renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} onSkip={vi.fn()} />)
    const names = [...html.matchAll(/aria-labelledby="(scheduled-skip-[^"]+)"/g)].map((m) => m[1])
    expect(names).toEqual([
      'scheduled-skip-vit:default:08:00 scheduled-label-vit:default:08:00',
      'scheduled-skip-vit:default:09:00 scheduled-label-vit:default:09:00',
    ])
    expect(html).toContain('id="scheduled-label-vit:default:08:00"')
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)).not.toContain('<button')
  })

  it('calls onSkip with the key of the row whose Skip is pressed', () => {
    const onSkip = vi.fn()
    const buttons = findAll(ScheduledCard({ rows: ROWS, moreMissed: 0, onSkip }), 'button')
    expect(buttons).toHaveLength(2)
    buttons[1].props.onClick()
    expect(onSkip).toHaveBeenCalledExactlyOnceWith('vit:default:09:00')
  })

  it('counts only what is missed or due in the badge, including the missed times left out', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)).toContain('>2<')
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={3} />)).toContain('>5<')
  })

  it('draws nothing when only the upcoming time is listed', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={[row('next', 'Vitamin D', '20:00')]} moreMissed={0} />)).toBe('')
  })

  it('says how many missed times are left out only when some are', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)).not.toContain('more missed')
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={2} />)).toContain('2 more missed')
  })

  it('draws nothing when there are no rows', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={[]} moreMissed={0} />)).toBe('')
  })
})

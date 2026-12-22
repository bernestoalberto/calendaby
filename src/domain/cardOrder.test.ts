import { describe, expect, it } from 'vitest'
import { CARD_IDS, parseCardOrder, placeCard, stepCard } from './cardOrder'
import type { CardId } from './cardOrder.model'
import { TABLE_CARD_ORDER as TABLE } from './todayCards.test-util'

const all = new Set<CardId>(CARD_IDS)

describe('parseCardOrder', () => {
  it('gives the default order when nothing readable is stored', () => {
    for (const raw of [undefined, '', 'not json', '{"a":1}']) expect(parseCardOrder(raw, TABLE)).toEqual([...TABLE])
  })

  it('keeps the stored order, dropping unknown and repeated ids', () => {
    const reversed = [...CARD_IDS].reverse()
    expect(parseCardOrder(JSON.stringify(['gone', ...reversed, reversed[0]]), TABLE)).toEqual(reversed)
  })

  it('drops the quick row that an older version stored', () => {
    expect(parseCardOrder(JSON.stringify(['sayIt', 'quick', 'handoff']), TABLE)).not.toContain('quick')
    expect(CARD_IDS).not.toContain('quick')
  })

  it('puts a card the stored order has never seen after its usual neighbour', () => {
    const without = CARD_IDS.filter((id) => id !== 'med' && id !== 'sayIt')
    const order = parseCardOrder(JSON.stringify([...without].reverse()), TABLE)
    expect(order[0]).toBe('sayIt')
    expect(order[order.indexOf('sleep') + 1]).toBe('med')
    expect(order).toHaveLength(CARD_IDS.length)
  })

  it('puts the scheduled card after the solids tip in a saved order from before it existed', () => {
    const saved = TABLE.filter((id) => id !== 'scheduled').reverse()
    const order = parseCardOrder(JSON.stringify(saved), TABLE)
    expect(order[order.indexOf('solidsTip') + 1]).toBe('scheduled')
    expect(order).toHaveLength(TABLE.length)
  })

  it('follows the table order, not CARD_IDS, when nothing readable is stored', () => {
    const table: CardId[] = ['handoff', 'feed', 'sayIt']
    for (const raw of [undefined, 'not json']) expect(parseCardOrder(raw, table)).toEqual(table)
  })

  it('drops a saved id the table no longer has', () => {
    expect(parseCardOrder(JSON.stringify(['feed', 'nap', 'sayIt']), ['sayIt', 'feed'])).toEqual(['feed', 'sayIt'])
  })

  it('puts a new table row after its table neighbour', () => {
    expect(parseCardOrder(JSON.stringify(['handoff', 'sayIt']), ['sayIt', 'growth', 'handoff'])).toEqual(['handoff', 'sayIt', 'growth'])
    expect(parseCardOrder(JSON.stringify(['handoff']), ['growth', 'handoff'])).toEqual(['growth', 'handoff'])
  })
})

describe('moving cards', () => {
  const order: CardId[] = ['feed', 'logGap', 'diaper', 'sleep']
  const visible = new Set<CardId>(['feed', 'diaper', 'sleep'])

  it('steps past hidden cards to the neighbour on screen', () => {
    expect(stepCard(order, 'diaper', -1, visible)).toEqual(['diaper', 'feed', 'logGap', 'sleep'])
    expect(stepCard(order, 'feed', 1, visible)).toEqual(['logGap', 'diaper', 'feed', 'sleep'])
  })

  it('stays put at either end', () => {
    expect(stepCard(order, 'feed', -1, visible)).toBe(order)
    expect(stepCard(order, 'sleep', 1, visible)).toBe(order)
  })

  it('places a dragged card before another, or at the end', () => {
    expect(placeCard(order, 'sleep', 'feed', visible)).toEqual(['sleep', 'feed', 'logGap', 'diaper'])
    expect(placeCard(order, 'feed', null, visible)).toEqual(['logGap', 'diaper', 'sleep', 'feed'])
    expect(placeCard([...CARD_IDS], 'feed', 'feed', all)).toEqual([...CARD_IDS])
  })
})

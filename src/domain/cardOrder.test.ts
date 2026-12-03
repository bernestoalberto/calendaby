import { describe, expect, it } from 'vitest'
import { CARD_IDS, parseCardOrder, placeCard, stepCard, type CardId } from './cardOrder'

const all = new Set<CardId>(CARD_IDS)

describe('parseCardOrder', () => {
  it('gives the default order when nothing readable is stored', () => {
    for (const raw of [undefined, '', 'not json', '{"a":1}']) expect(parseCardOrder(raw)).toEqual([...CARD_IDS])
  })

  it('keeps the stored order, dropping unknown and repeated ids', () => {
    const reversed = [...CARD_IDS].reverse()
    expect(parseCardOrder(JSON.stringify(['gone', ...reversed, reversed[0]]))).toEqual(reversed)
  })

  it('drops the quick row that an older version stored', () => {
    expect(parseCardOrder(JSON.stringify(['sayIt', 'quick', 'handoff']))).not.toContain('quick')
    expect(CARD_IDS).not.toContain('quick')
  })

  it('puts a card the stored order has never seen after its usual neighbour', () => {
    const without = CARD_IDS.filter((id) => id !== 'med' && id !== 'sayIt')
    const order = parseCardOrder(JSON.stringify([...without].reverse()))
    expect(order[0]).toBe('sayIt')
    expect(order[order.indexOf('sleep') + 1]).toBe('med')
    expect(order).toHaveLength(CARD_IDS.length)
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

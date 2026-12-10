import { describe, expect, it } from 'vitest'
import { createSpeechGate } from './speechGate'

describe('speech gate', () => {
  it('drops results before listening starts', () => {
    expect(createSpeechGate().accepts()).toBe(false)
  })

  it('keeps delivering the final result after stop', () => {
    const gate = createSpeechGate()
    gate.start()
    gate.stop()
    expect(gate.accepts()).toBe(true)
  })

  it('discards a late result after cancel', () => {
    const gate = createSpeechGate()
    gate.start()
    gate.cancel()
    expect(gate.accepts()).toBe(false)
  })
})

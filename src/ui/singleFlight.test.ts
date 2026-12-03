import { describe, expect, it, vi } from 'vitest'
import { singleFlight } from './singleFlight'

describe('singleFlight', () => {
  it('ignores calls while one is pending, and allows the next after', async () => {
    let done = () => {}
    const task = vi.fn(() => new Promise<void>((resolve) => (done = resolve)))
    const run = singleFlight()
    const first = run(task)
    void run(task)
    expect(task).toHaveBeenCalledTimes(1)
    done()
    await first
    void run(task)
    expect(task).toHaveBeenCalledTimes(2)
  })
})

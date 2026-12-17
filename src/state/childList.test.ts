import { describe, expect, it, vi } from 'vitest'
import type { ChildProfile } from '../domain/children.model'
import { childListActions } from './childList'
import type { ChildListPort } from './childList.model'

const LEO: ChildProfile = { id: 'leo', name: 'Leo' } as ChildProfile

function setup(port: Partial<ChildListPort>) {
  const hooks = { onError: vi.fn(), requestSync: vi.fn() }
  const reload = vi.fn(async () => {})
  return { hooks, reload, actions: childListActions(port as ChildListPort, hooks, reload) }
}

describe('childListActions', () => {
  it('reloads and requests a sync after a write', async () => {
    const { hooks, reload, actions } = setup({ addChild: async () => LEO, removeChild: async () => {} })
    expect(await actions.add({ name: 'Leo' })).toBe(LEO)
    expect(await actions.remove('leo')).toBe(true)
    expect(reload).toHaveBeenCalledTimes(2)
    expect(hooks.requestSync).toHaveBeenCalledTimes(2)
    expect(hooks.onError).not.toHaveBeenCalled()
  })

  it('shows a refused add or edit to the parent and does not sync', async () => {
    const refuse = async () => {
      throw new Error('At most 10 children are supported')
    }
    const { hooks, actions } = setup({ addChild: refuse, updateChild: refuse })
    expect(await actions.add({ name: 'Leo' })).toBeUndefined()
    await actions.update('leo', { name: '' })
    expect(hooks.onError).toHaveBeenNthCalledWith(1, 'At most 10 children are supported')
    expect(hooks.onError).toHaveBeenCalledTimes(2)
    expect(hooks.requestSync).not.toHaveBeenCalled()
  })

  it('reports a failed remove so the screen keeps the selected baby', async () => {
    const { hooks, actions } = setup({
      removeChild: async () => {
        throw new Error('disk full')
      },
    })
    expect(await actions.remove('leo')).toBe(false)
    expect(hooks.onError).toHaveBeenCalledWith('disk full')
  })
})

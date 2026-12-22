import { beforeEach, describe, expect, it } from 'vitest'
import { openShared, type SharedStore } from './household.js'
import { homeFulfill, HomeRequest } from './homeScenes.js'

// 3:30 PM in New York (UTC-5 in December).
const NOW = new Date('2026-12-22T20:30:00Z')

let store: SharedStore
let household: string

beforeEach(async () => {
  store = await openShared({ url: ':memory:' })
  household = await store.ensureHousehold('dad', 'Ernesto')
  await store.syncSettings(household, [{ key: 'timeZone', value: 'America/New_York', onlyIfMissing: false }])
})

const fulfill = (body: unknown, userId = 'dad') => homeFulfill(store, userId, HomeRequest.parse(body), NOW)
const execute = (ids: string[], userId = 'dad') =>
  fulfill(
    {
      requestId: 'r1',
      inputs: [
        {
          intent: 'action.devices.EXECUTE',
          payload: { commands: [{ devices: ids.map((id) => ({ id })), execution: [{ command: 'action.devices.commands.ActivateScene', params: { deactivate: false } }] }] },
        },
      ],
    },
    userId,
  )
const logged = async () => (await store.changesSince(household, 0)).changes.filter((c) => !c.deleted).map((c) => c.event)

describe('Google Home scenes', () => {
  it('lists the scenes as one-way scene devices for this parent', async () => {
    const reply = await fulfill({ requestId: 'r1', inputs: [{ intent: 'action.devices.SYNC' }] })
    expect(reply.requestId).toBe('r1')
    expect(reply.payload).toMatchObject({ agentUserId: 'dad' })
    const devices = (reply.payload as { devices: { id: string; type: string; traits: string[]; attributes: unknown; name: { name: string } }[] }).devices
    expect(devices.map((d) => d.name.name)).toContain('Wet diaper')
    expect(devices.every((d) => d.type === 'action.devices.types.SCENE' && d.traits.join() === 'action.devices.traits.Scene')).toBe(true)
    expect(devices[0]?.attributes).toEqual({ sceneReversible: false })
  })

  it('logs a wet diaper through the parent, marked as Google Home', async () => {
    const reply = await execute(['wet-diaper'])
    expect(reply.payload).toEqual({ commands: [{ ids: ['wet-diaper'], status: 'SUCCESS', states: { online: true } }] })
    expect(await logged()).toEqual([expect.objectContaining({ kind: 'diaper', contents: 'wet', at: NOW.getTime(), loggedBy: 'Ernesto via Google Home' })])
  })

  it('repeats the last bottle amount, and says it cannot without one', async () => {
    expect(await execute(['same-bottle'])).toMatchObject({ payload: { commands: [{ status: 'ERROR', errorCode: 'actionNotAvailable' }] } })
    await store.putEvents(household, [{ id: 'b1', kind: 'feed', method: 'bottle', amountMl: 120, at: NOW.getTime() - 3 * 3_600_000, loggedBy: 'Ana' }])
    expect(await execute(['same-bottle'])).toMatchObject({ payload: { commands: [{ status: 'SUCCESS' }] } })
    expect((await logged()).at(-1)).toMatchObject({ kind: 'feed', method: 'bottle', amountMl: 120, at: NOW.getTime() })
  })

  it('undoes the last speaker entry only', async () => {
    await execute(['asleep'])
    expect(await execute(['undo'])).toMatchObject({ payload: { commands: [{ status: 'SUCCESS' }] } })
    expect(await logged()).toEqual([])
    expect(await execute(['undo'])).toMatchObject({ payload: { commands: [{ status: 'ERROR', errorCode: 'actionNotAvailable' }] } })
  })

  it('reports unknown scenes and parents without a household', async () => {
    expect(await execute(['nope'])).toMatchObject({ payload: { commands: [{ ids: ['nope'], status: 'ERROR', errorCode: 'deviceNotFound' }] } })
    expect(await execute(['wet-diaper'], 'stranger')).toMatchObject({ payload: { commands: [{ status: 'ERROR', errorCode: 'authFailure' }] } })
  })

  it('answers QUERY as online and DISCONNECT with nothing', async () => {
    const query = await fulfill({ requestId: 'r2', inputs: [{ intent: 'action.devices.QUERY', payload: { devices: [{ id: 'awake' }, { id: 'nope' }] } }] })
    expect(query.payload).toEqual({ devices: { awake: { online: true, status: 'SUCCESS' }, nope: { status: 'ERROR', errorCode: 'deviceNotFound' } } })
    expect(await fulfill({ requestId: 'r3', inputs: [{ intent: 'action.devices.DISCONNECT' }] })).toEqual({ requestId: 'r3' })
  })
})

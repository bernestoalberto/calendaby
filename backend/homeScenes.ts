import { z } from 'zod'
import type { SharedStore } from './household.js'
import type { CommandResult, HomeRequestBody, Scene } from './homeScenes.model.js'
import { voiceLog, voiceUndo } from './voice.js'

const SCENE_TYPE = 'action.devices.types.SCENE'
const SCENE_TRAIT = 'action.devices.traits.Scene'
const ACTIVATE = 'action.devices.commands.ActivateScene'
const BOTTLE_LOOKBACK_MS = 14 * 24 * 60 * 60 * 1000
const SOURCE = 'home'

/**
 * The speaker commands ("Hey Google, activate wet diaper"). Scenes carry no amounts or times, so each one is a fixed
 * entry logged now; "Same bottle" repeats the household's last bottle amount. Private test integration only (phase 2b).
 */
const SCENES: Scene[] = [
  { id: 'wet-diaper', name: 'Wet diaper', nicknames: ['wet nappy'], action: { said: 'wet diaper' } },
  { id: 'dirty-diaper', name: 'Dirty diaper', nicknames: ['poopy diaper', 'dirty nappy'], action: { said: 'dirty diaper' } },
  { id: 'both-diaper', name: 'Wet and dirty diaper', nicknames: ['messy diaper'], action: { said: 'wet and dirty diaper' } },
  { id: 'asleep', name: 'Baby asleep', nicknames: ['baby sleeping', 'nap started'], action: { said: 'fell asleep' } },
  { id: 'awake', name: 'Baby awake', nicknames: ['baby woke up', 'nap over'], action: { said: 'woke up' } },
  { id: 'same-bottle', name: 'Same bottle', nicknames: ['usual bottle', 'another bottle'], action: { repeat: 'bottle' } },
  { id: 'undo', name: 'Undo baby log', nicknames: ['undo Calendaby'], action: { undo: true } },
]

const Device = z.object({ id: z.string() })
export const HomeRequest = z.object({
  requestId: z.string(),
  inputs: z
    .array(
      z.discriminatedUnion('intent', [
        z.object({ intent: z.literal('action.devices.SYNC') }),
        z.object({ intent: z.literal('action.devices.QUERY'), payload: z.object({ devices: z.array(Device) }) }),
        z.object({
          intent: z.literal('action.devices.EXECUTE'),
          payload: z.object({
            commands: z.array(z.object({ devices: z.array(Device), execution: z.array(z.object({ command: z.string() })) })),
          }),
        }),
        z.object({ intent: z.literal('action.devices.DISCONNECT') }),
      ]),
    )
    .length(1),
})

const sceneOf = (id: string) => SCENES.find((s) => s.id === id)
const failed = (ids: string[], errorCode: string): CommandResult => ({ ids, status: 'ERROR', errorCode })

/** Runs one scene. Errors use Google's codes so the speaker says something sensible. */
async function activate(store: SharedStore, userId: string, scene: Scene, now: Date): Promise<CommandResult> {
  const request = { userId, now, source: SOURCE } as const
  const ok: CommandResult = { ids: [scene.id], status: 'SUCCESS', states: { online: true } }
  const { action } = scene
  if ('undo' in action) return (await voiceUndo(store, request)).removed ? ok : failed([scene.id], 'actionNotAvailable')
  let said: string
  if ('repeat' in action) {
    const householdId = await store.householdOf(userId)
    const events = householdId ? await store.recentEvents(householdId, now.getTime() - BOTTLE_LOOKBACK_MS) : []
    const last = events.filter((e) => e.kind === 'feed' && e.method === 'bottle' && e.amountMl).at(-1)
    if (last?.kind !== 'feed' || !last.amountMl) return failed([scene.id], 'actionNotAvailable')
    said = `bottle ${Math.round(last.amountMl)} ml`
  } else said = action.said
  await voiceLog(store, { ...request, text: said })
  return ok
}

/** Answers one Google Home cloud-to-cloud fulfillment request for a linked parent. */
export async function homeFulfill(store: SharedStore, userId: string, body: HomeRequestBody, now: Date = new Date()) {
  const { requestId } = body
  const input = body.inputs[0]
  switch (input?.intent) {
    case 'action.devices.SYNC':
      return {
        requestId,
        payload: {
          agentUserId: userId,
          devices: SCENES.map((s) => ({
            id: s.id,
            type: SCENE_TYPE,
            traits: [SCENE_TRAIT],
            name: { name: s.name, nicknames: s.nicknames },
            willReportState: false,
            attributes: { sceneReversible: false },
          })),
        },
      }
    case 'action.devices.QUERY':
      return {
        requestId,
        payload: {
          devices: Object.fromEntries(
            input.payload.devices.map(({ id }) => [id, sceneOf(id) ? { online: true, status: 'SUCCESS' } : { status: 'ERROR', errorCode: 'deviceNotFound' }]),
          ),
        },
      }
    case 'action.devices.EXECUTE': {
      const linked = Boolean(await store.householdOf(userId))
      const run = (id: string, activates: boolean): Promise<CommandResult> | CommandResult => {
        const scene = sceneOf(id)
        if (!scene) return failed([id], 'deviceNotFound')
        if (!activates) return failed([id], 'functionNotSupported')
        return linked ? activate(store, userId, scene, now) : failed([id], 'authFailure')
      }
      const commands = await Promise.all(
        input.payload.commands.flatMap((c) => c.devices.map(({ id }) => run(id, c.execution.some((e) => e.command === ACTIVATE)))),
      )
      return { requestId, payload: { commands } }
    }
    default:
      return { requestId }
  }
}

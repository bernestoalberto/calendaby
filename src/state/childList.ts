import type { ChildProfile, NewChildInput } from '../domain/children.model'
import type { ChildProfilePatch } from '../domain/childStore.model'
import type { ChildListHooks, ChildListPort } from './childList.model'

const ADD_FAILED_MESSAGE = "Couldn't add child"
const SAVE_FAILED_MESSAGE = "Couldn't save child"
const REMOVE_FAILED_MESSAGE = "Couldn't remove child"
export const LOAD_FAILED_MESSAGE = "Couldn't load the children"

const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

/** Writes one baby change, then reloads and asks for a sync; a refused write is shown to the parent instead. */
async function write<T>(
  hooks: ChildListHooks,
  reload: () => Promise<void>,
  fallback: string,
  step: () => Promise<T>,
): Promise<T | undefined> {
  try {
    const result = await step()
    await reload()
    hooks.requestSync()
    return result
  } catch (err) {
    hooks.onError(messageOf(err, fallback))
    return undefined
  }
}

/** The baby list's writes, free of React so they can be tested on their own. */
export function childListActions(port: ChildListPort, hooks: ChildListHooks, reload: () => Promise<void>) {
  return {
    add: (input: NewChildInput): Promise<ChildProfile | undefined> => write(hooks, reload, ADD_FAILED_MESSAGE, () => port.addChild(input)),
    update: async (id: string, patch: ChildProfilePatch): Promise<void> => {
      await write(hooks, reload, SAVE_FAILED_MESSAGE, () => port.updateChild(id, patch))
    },
    /** True when the baby was removed, so the screen only moves to the first baby then. */
    remove: async (id: string): Promise<boolean> =>
      (await write(hooks, reload, REMOVE_FAILED_MESSAGE, async () => {
        await port.removeChild(id)
        return true
      })) ?? false,
  }
}
